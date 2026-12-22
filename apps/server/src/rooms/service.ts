import { randomInt } from 'node:crypto';
import { type Database, schema } from '@auction/database';
import {
  auctionConfigSchema,
  avatarKeySchema,
  JOIN_CODE_ALPHABET,
  JOIN_CODE_LENGTH,
  type BidReply,
  type PlaceBid,
  type RoomPreview,
  type RoomSettings,
  type RoomView,
  type SellStake,
  startBlockers,
} from '@auction/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lt,
  not,
  or,
  sql,
} from 'drizzle-orm';
import { AppError } from '../errors.ts';
import { listBids, listLedger, listMatches } from './history.ts';
import {
  abandonMatch,
  advanceMatch,
  type Change,
  countEligibleItems,
  endMatch,
  hasPlayed,
  loadMatchView,
  loadResults,
  pauseMatch,
  placeBid,
  recoverMatch,
  rejectBid,
  resumeMatch,
  sell,
  type Room,
  skipItem,
  startMatch,
  type Transaction,
} from './match.ts';

const { categories, matches, roomEvents, roomMembers, rooms, roomSpectators, users, wallets } =
  schema;
const MAX_SPECTATORS = 50;

const LOBBY = ['WAITING', 'READY_CHECK'] as const;
const RUNNING = ['IN_PROGRESS', 'PAUSED'] as const;
const isRunning = (room: Room) => room.status === 'IN_PROGRESS' || room.status === 'PAUSED';
const inLobby = (room: Room) => room.status === 'WAITING' || room.status === 'READY_CHECK';

/** How long a disconnected person keeps their place in a lobby. */
export const GRACE = {
  hostMs: 60_000,
  seatMs: 2 * 60_000,
  emptyRoomMs: 10 * 60_000,
};

/** Called after changes are saved, with the state after the last of them. */
export type Publish = (room: RoomView, changes: Change[]) => void;

const notFound = () =>
  new AppError(404, 'ROOM_NOT_FOUND', 'That room does not exist, or it has closed.');

function createJoinCode() {
  const pick = () => JOIN_CODE_ALPHABET[randomInt(JOIN_CODE_ALPHABET.length)];
  return Array.from({ length: JOIN_CODE_LENGTH }, pick).join('');
}

function violates(error: unknown, constraint: string) {
  const cause = error instanceof Error ? error.cause : undefined;
  return cause instanceof Error && 'constraint' in cause && cause.constraint === constraint;
}

/** PostgreSQL gave up waiting for another change to the same room. */
function isLockTimeout(error: unknown) {
  const cause = error instanceof Error ? error.cause : undefined;
  return cause instanceof Error && 'code' in cause && cause.code === '55P03';
}

export function createRoomService({ db }: Database, publish: Publish) {
  const seats = (tx: Transaction, roomId: string) =>
    tx
      .select()
      .from(roomMembers)
      .where(and(eq(roomMembers.roomId, roomId), eq(roomMembers.active, true)))
      .orderBy(asc(roomMembers.joinedAt), asc(roomMembers.id));

  async function findCategoryName(tx: Transaction | Database['db'], slug: string | null) {
    if (!slug) return null;
    const [category] = await tx
      .select({ name: categories.name })
      .from(categories)
      .where(eq(categories.slug, slug));
    return category?.name ?? null;
  }

  async function toView(tx: Transaction, room: Room): Promise<RoomView> {
    const config = auctionConfigSchema.parse(room.config);
    const participants = await tx
      .select({
        userId: users.id,
        username: users.username,
        displayName: users.displayName,
        avatarKey: users.avatarKey,
        ready: roomMembers.ready,
        muted: roomMembers.muted,
        disconnectedAt: roomMembers.disconnectedAt,
      })
      .from(roomMembers)
      .innerJoin(users, eq(roomMembers.userId, users.id))
      .where(and(eq(roomMembers.roomId, room.id), eq(roomMembers.active, true)))
      .orderBy(asc(roomMembers.joinedAt), asc(roomMembers.id));
    const [spectators] = await tx
      .select({ total: count() })
      .from(roomSpectators)
      .where(and(eq(roomSpectators.roomId, room.id), eq(roomSpectators.watching, true)));
    return {
      id: room.id,
      sequence: room.eventSequence,
      status: room.status,
      name: room.name,
      visibility: room.visibility,
      joinCode: room.joinCode,
      hostUserId: room.hostUserId,
      config,
      categoryName: await findCategoryName(tx, config.categorySlug),
      participants: participants.map(({ disconnectedAt, avatarKey, ...person }) => ({
        ...person,
        avatarKey: avatarKeySchema.catch('star').parse(avatarKey),
        connected: disconnectedAt === null,
      })),
      spectatorCount: spectators?.total ?? 0,
      match: await loadMatchView(tx, room),
    };
  }

  /**
   * Every change to a room goes through here. Locking the room's row puts changes in a single
   * order, and the numbered events are saved in the same transaction as the change they describe.
   * `apply` returns nothing when there is nothing to change.
   */
  async function change(
    roomId: string,
    apply: (tx: Transaction, room: Room) => Promise<Change | Change[] | null>,
  ): Promise<RoomView> {
    try {
      const { view, changes } = await db.transaction(async (tx) => {
        await tx.execute(sql`set local lock_timeout = '3s'`);
        const [room] = await tx.select().from(rooms).where(eq(rooms.id, roomId)).for('update');
        if (!room) throw notFound();
        const changes = [(await apply(tx, room)) ?? []].flat();
        if (changes.length === 0) return { view: await toView(tx, room), changes };
        const [updated] = await tx
          .update(rooms)
          .set({ eventSequence: room.eventSequence + changes.length, updatedAt: sql`now()` })
          .where(eq(rooms.id, roomId))
          .returning();
        if (!updated) throw notFound();
        await tx.insert(roomEvents).values(
          changes.map((event, index) => ({
            roomId,
            sequence: room.eventSequence + index + 1,
            ...event,
          })),
        );
        return { view: await toView(tx, updated), changes };
      });
      if (changes.length > 0) publish(view, changes);
      return view;
    } catch (error) {
      if (!isLockTimeout(error)) throw error;
      throw new AppError(503, 'SERVER_BUSY', 'The server is busy. Please try again.');
    }
  }

  async function requireSeat(tx: Transaction, room: Room, userId: string) {
    const seat = (await seats(tx, room.id)).find((s) => s.userId === userId);
    // The same answer as for a missing room, so outsiders learn nothing.
    if (!seat) throw notFound();
    return seat;
  }

  async function requireHost(tx: Transaction, room: Room, userId: string) {
    await requireSeat(tx, room, userId);
    if (room.hostUserId !== userId) {
      throw new AppError(403, 'HOST_ONLY', 'Only the host can do that.');
    }
  }

  function requireLobby(room: Room) {
    if (!inLobby(room)) {
      throw new AppError(409, 'ROOM_LOCKED', 'That cannot be changed now.');
    }
  }

  async function checkSelection(tx: Transaction, { config }: RoomSettings) {
    const { itemCount } = config;
    const available = await countEligibleItems(tx, config);
    if (itemCount > available) {
      const message = `Only ${available} ${available === 1 ? 'item is' : 'items are'} in this category.`;
      throw new AppError(400, 'INVALID_INPUT', message, { 'config.itemCount': message });
    }
  }

  const alreadyInRoom = () =>
    new AppError(409, 'ALREADY_IN_ROOM', 'You are already in another room. Leave it first.');

  async function closeRoom(tx: Transaction, room: Room, reason: string): Promise<Change> {
    await tx
      .update(rooms)
      .set({ status: 'CANCELLED', joinCode: null, closedReason: reason, completedAt: sql`now()` })
      .where(eq(rooms.id, room.id));
    await tx
      .update(roomMembers)
      .set({ active: false, leftAt: sql`now()` })
      .where(and(eq(roomMembers.roomId, room.id), eq(roomMembers.active, true)));
    return { type: 'room_closed', payload: { reason } };
  }

  /** Prefers people who are connected, then whoever has been here longest. */
  async function nextHost(tx: Transaction, room: Room) {
    const others = (await seats(tx, room.id)).filter((s) => s.userId !== room.hostUserId);
    return others.find((s) => !s.disconnectedAt) ?? others[0];
  }

  const giveHost = (tx: Transaction, room: Room, userId: string) =>
    tx.update(rooms).set({ hostUserId: userId }).where(eq(rooms.id, room.id));

  async function takeSeat(roomId: string, userId: string) {
    try {
      return await change(roomId, async (tx, room) => {
        const [previous] = await tx
          .select()
          .from(roomMembers)
          .where(and(eq(roomMembers.roomId, room.id), eq(roomMembers.userId, userId)));
        if (previous?.active) return null;
        if (previous?.removed) {
          throw new AppError(403, 'REMOVED_FROM_ROOM', 'The host removed you from this room.');
        }
        if (!inLobby(room)) {
          throw new AppError(409, 'ROOM_STARTED', 'This auction has already started.');
        }
        const { maxParticipants } = auctionConfigSchema.parse(room.config);
        if ((await seats(tx, room.id)).length >= maxParticipants) {
          throw new AppError(409, 'ROOM_FULL', 'This room is full.');
        }
        const fresh = {
          active: true,
          ready: false,
          joinedAt: sql`clock_timestamp()`,
          disconnectedAt: sql`now()`,
          leftAt: null,
        };
        await tx
          .insert(roomMembers)
          .values({ roomId: room.id, userId, ...fresh })
          .onConflictDoUpdate({ target: [roomMembers.roomId, roomMembers.userId], set: fresh });
        return { type: 'participant_joined', payload: { userId } };
      });
    } catch (error) {
      if (violates(error, 'room_members_one_active_room')) throw alreadyInRoom();
      throw error;
    }
  }

  /** Lets someone watch a running match. They get no seat, no budget and no vote. */
  const startWatching = (roomId: string, userId: string) =>
    change(roomId, async (tx, room) => {
      const [member] = await tx
        .select()
        .from(roomMembers)
        .where(and(eq(roomMembers.roomId, roomId), eq(roomMembers.userId, userId)));
      if (member?.active) return null;
      if (member?.removed) {
        throw new AppError(403, 'REMOVED_FROM_ROOM', 'The host removed you from this room.');
      }
      if (!isRunning(room)) {
        throw new AppError(409, 'NOT_IN_PROGRESS', 'You can watch while the auction is running.');
      }
      if (!auctionConfigSchema.parse(room.config).allowSpectators) {
        throw new AppError(403, 'SPECTATORS_OFF', 'The host does not allow spectators.');
      }
      const watching = await tx
        .select({ userId: roomSpectators.userId })
        .from(roomSpectators)
        .where(and(eq(roomSpectators.roomId, roomId), eq(roomSpectators.watching, true)));
      if (watching.length >= MAX_SPECTATORS && !watching.some((s) => s.userId === userId)) {
        throw new AppError(409, 'ROOM_FULL', 'Too many people are watching this auction.');
      }
      await tx.insert(roomSpectators).values({ roomId, userId }).onConflictDoNothing();
      return null;
    });

  async function isSpectator(tx: Transaction | Database['db'], roomId: string, userId: string) {
    const [found] = await tx
      .select({ userId: roomSpectators.userId })
      .from(roomSpectators)
      .where(and(eq(roomSpectators.roomId, roomId), eq(roomSpectators.userId, userId)));
    return Boolean(found);
  }

  async function findOpenRoomByCode(code: string) {
    const [room] = await db.select().from(rooms).where(eq(rooms.joinCode, code));
    if (!room) {
      const message = 'No open room uses that code. Check it, or ask the host for a new one.';
      throw new AppError(404, 'ROOM_NOT_FOUND', message, { code: message });
    }
    return room;
  }

  async function toPreviews(found: Room[]): Promise<RoomPreview[]> {
    if (found.length === 0) return [];
    const people = await db
      .select({
        roomId: roomMembers.roomId,
        userId: roomMembers.userId,
        displayName: users.displayName,
      })
      .from(roomMembers)
      .innerJoin(users, eq(roomMembers.userId, users.id))
      .where(
        and(
          inArray(
            roomMembers.roomId,
            found.map((r) => r.id),
          ),
          eq(roomMembers.active, true),
        ),
      );
    const names = new Map(
      (await db.select({ slug: categories.slug, name: categories.name }).from(categories)).map(
        (c) => [c.slug, c.name],
      ),
    );
    return found.map((room) => {
      const config = auctionConfigSchema.parse(room.config);
      const inRoom = people.filter((p) => p.roomId === room.id);
      const full = inRoom.length >= config.maxParticipants;
      return {
        id: room.id,
        name: room.name,
        hostName: inRoom.find((p) => p.userId === room.hostUserId)?.displayName ?? 'Unknown',
        participantCount: inRoom.length,
        closedTo: !inLobby(room) ? 'STARTED' : full ? 'FULL' : null,
        canWatch: isRunning(room) && config.allowSpectators,
        config,
        categoryName: config.categorySlug ? (names.get(config.categorySlug) ?? null) : null,
      };
    });
  }

  async function createRoom(userId: string, settings: RoomSettings, rematchOf?: string) {
    try {
      return await db.transaction(async (tx) => {
        await checkSelection(tx, settings);
        const [room] = await tx
          .insert(rooms)
          .values({ ...settings, hostUserId: userId, joinCode: createJoinCode(), rematchOf })
          .returning();
        if (!room) throw new Error('The room was not created');
        await tx.insert(roomMembers).values({ roomId: room.id, userId });
        return toView(tx, room);
      });
    } catch (error) {
      if (violates(error, 'room_members_one_active_room')) throw alreadyInRoom();
      throw error;
    }
  }

  const resultsNotFound = () =>
    new AppError(404, 'NOT_FOUND', 'That match does not exist, or you did not play in it.');

  /** The room of a finished match that this person played in or, if that is enough, watched. */
  async function requireFinished(matchId: string, userId: string, who: 'player' | 'viewer') {
    const [found] = await db
      .select({ room: rooms, walletId: wallets.id })
      .from(matches)
      .innerJoin(rooms, eq(matches.roomId, rooms.id))
      .leftJoin(wallets, and(eq(wallets.matchId, matches.id), eq(wallets.userId, userId)))
      .where(and(eq(matches.id, matchId), isNotNull(matches.completedAt)));
    const allowed =
      found?.walletId ||
      (found && who === 'viewer' && (await isSpectator(db, found.room.id, userId)));
    if (!found || !allowed) throw resultsNotFound();
    return found.room;
  }

  async function findRematch(matchId: string) {
    const [room] = await db
      .select()
      .from(rooms)
      .where(and(eq(rooms.rematchOf, matchId), inArray(rooms.status, [...LOBBY, ...RUNNING])));
    return room;
  }

  return {
    create: (userId: string, settings: RoomSettings) => createRoom(userId, settings),

    /** For people with a seat in the room, spectators, and players once their match is over. */
    view: (roomId: string, userId: string) =>
      db.transaction(async (tx) => {
        const [room] = await tx.select().from(rooms).where(eq(rooms.id, roomId)).for('share');
        if (!room) throw notFound();
        // After a match, everyone who played may look back at it.
        const finished = room.status === 'COMPLETED' && (await hasPlayed(tx, roomId, userId));
        const mayWatch =
          (isRunning(room) || room.status === 'COMPLETED') &&
          (await isSpectator(tx, roomId, userId));
        if (!finished && !mayWatch) await requireSeat(tx, room, userId);
        return toView(tx, room);
      }),

    async current(userId: string) {
      const [room] = await db
        .select({ id: rooms.id, name: rooms.name })
        .from(roomMembers)
        .innerJoin(rooms, eq(roomMembers.roomId, rooms.id))
        .where(and(eq(roomMembers.userId, userId), eq(roomMembers.active, true)));
      return room ?? null;
    },

    async previewByCode(code: string) {
      const [preview] = await toPreviews([await findOpenRoomByCode(code)]);
      if (!preview) throw notFound();
      return preview;
    },

    async listPublic() {
      const someoneConnected = db
        .select({ id: roomMembers.roomId })
        .from(roomMembers)
        .where(and(eq(roomMembers.active, true), isNull(roomMembers.disconnectedAt)));
      const found = await db
        .select()
        .from(rooms)
        .where(
          and(
            eq(rooms.visibility, 'PUBLIC'),
            inArray(rooms.status, [...LOBBY, ...RUNNING]),
            inArray(rooms.id, someoneConnected),
          ),
        )
        .orderBy(desc(rooms.createdAt))
        .limit(50);
      return (await toPreviews(found)).filter((room) => room.closedTo === null || room.canWatch);
    },

    joinByCode: async (code: string, userId: string) =>
      takeSeat((await findOpenRoomByCode(code)).id, userId),

    watchByCode: async (code: string, userId: string) =>
      startWatching((await findOpenRoomByCode(code)).id, userId),

    async watchPublic(roomId: string, userId: string) {
      const [room] = await db
        .select({ visibility: rooms.visibility })
        .from(rooms)
        .where(eq(rooms.id, roomId));
      if (room?.visibility !== 'PUBLIC') throw notFound();
      return startWatching(roomId, userId);
    },

    /** Works in the lobby and during the match. */
    setMuted: (roomId: string, userId: string, targetId: string, muted: boolean) =>
      change(roomId, async (tx, room) => {
        await requireHost(tx, room, userId);
        const seat = await requireSeat(tx, room, targetId);
        if (seat.muted === muted) return null;
        await tx.update(roomMembers).set({ muted }).where(eq(roomMembers.id, seat.id));
        return { type: 'participant_muted', payload: { userId: targetId, muted } };
      }),

    /** For staff. The caller records why, in the same transaction. */
    closeByStaff: (roomId: string, record: (tx: Transaction, room: Room) => Promise<void>) =>
      change(roomId, async (tx, room) => {
        if (!inLobby(room) && !isRunning(room)) {
          throw new AppError(409, 'CONFLICT', 'This room has already closed.');
        }
        await record(tx, room);
        return inLobby(room)
          ? closeRoom(tx, room, 'closed_by_staff')
          : abandonMatch(tx, room, Date.now());
      }),

    async joinPublic(roomId: string, userId: string) {
      const [room] = await db
        .select({ visibility: rooms.visibility })
        .from(rooms)
        .where(eq(rooms.id, roomId));
      if (room?.visibility !== 'PUBLIC') throw notFound();
      return takeSeat(roomId, userId);
    },

    setReady: (roomId: string, userId: string, ready: boolean) =>
      change(roomId, async (tx, room) => {
        const seat = await requireSeat(tx, room, userId);
        requireLobby(room);
        if (seat.ready === ready) return null;
        await tx.update(roomMembers).set({ ready }).where(eq(roomMembers.id, seat.id));
        return { type: 'participant_ready_changed', payload: { userId, ready } };
      }),

    updateSettings: (roomId: string, userId: string, settings: RoomSettings) =>
      change(roomId, async (tx, room) => {
        await requireHost(tx, room, userId);
        if (room.status !== 'WAITING') {
          throw new AppError(409, 'ROOM_LOCKED', 'Settings are locked during the ready check.');
        }
        await checkSelection(tx, settings);
        const seated = (await seats(tx, room.id)).length;
        if (settings.config.maxParticipants < seated) {
          const message = `${seated} players are already here.`;
          throw new AppError(400, 'INVALID_INPUT', message, { 'config.maxParticipants': message });
        }
        await tx.update(rooms).set(settings).where(eq(rooms.id, room.id));
        // People agreed to the old settings, so they are asked again.
        await tx.update(roomMembers).set({ ready: false }).where(eq(roomMembers.roomId, room.id));
        return { type: 'room_settings_changed', payload: { userId } };
      }),

    setReadyCheck: (roomId: string, userId: string, open: boolean) =>
      change(roomId, async (tx, room) => {
        await requireHost(tx, room, userId);
        requireLobby(room);
        const status = open ? 'READY_CHECK' : 'WAITING';
        if (room.status === status) return null;
        await tx.update(rooms).set({ status }).where(eq(rooms.id, room.id));
        return { type: open ? 'ready_check_started' : 'ready_check_cancelled', payload: {} };
      }),

    transferHost: (roomId: string, userId: string, toUserId: string) =>
      change(roomId, async (tx, room) => {
        await requireHost(tx, room, userId);
        requireLobby(room);
        await requireSeat(tx, room, toUserId);
        if (toUserId === userId) return null;
        await giveHost(tx, room, toUserId);
        return { type: 'host_changed', payload: { userId: toUserId, reason: 'transferred' } };
      }),

    removeParticipant: (roomId: string, userId: string, targetId: string) =>
      change(roomId, async (tx, room) => {
        await requireHost(tx, room, userId);
        requireLobby(room);
        const seat = await requireSeat(tx, room, targetId);
        if (targetId === userId) {
          throw new AppError(400, 'BAD_REQUEST', 'To go yourself, leave the room.');
        }
        await tx
          .update(roomMembers)
          .set({ active: false, removed: true, leftAt: sql`now()` })
          .where(eq(roomMembers.id, seat.id));
        return { type: 'participant_left', payload: { userId: targetId, reason: 'removed' } };
      }),

    leave: (roomId: string, userId: string) =>
      change(roomId, async (tx, room) => {
        const seat = await requireSeat(tx, room, userId);
        if (room.hostUserId === userId) {
          const next = await nextHost(tx, room);
          if (next) await giveHost(tx, room, next.userId);
          else if (inLobby(room)) return closeRoom(tx, room, 'everyone_left');
        }
        await tx
          .update(roomMembers)
          .set({ active: false, leftAt: sql`now()` })
          .where(eq(roomMembers.id, seat.id));
        const left: Change = { type: 'participant_left', payload: { userId, reason: 'left' } };
        // A bid they already made still counts, unless nobody remains to play against.
        const empty = isRunning(room) && (await seats(tx, room.id)).length === 0;
        return empty ? [left, ...(await abandonMatch(tx, room, Date.now()))] : left;
      }),

    close: (roomId: string, userId: string) =>
      change(roomId, async (tx, room) => {
        await requireHost(tx, room, userId);
        requireLobby(room);
        return closeRoom(tx, room, 'closed_by_host');
      }),

    start: (roomId: string, userId: string) =>
      change(roomId, async (tx, room) => {
        await requireHost(tx, room, userId);
        requireLobby(room);
        const [blocker] = startBlockers(await toView(tx, room));
        if (blocker) throw new AppError(409, 'NOT_READY', blocker);
        const playerIds = (await seats(tx, roomId)).map((seat) => seat.userId);
        return startMatch(tx, room, playerIds, Date.now());
      }),

    /** `receivedAt` is when the server first saw the request, before any waiting. */
    async placeBid(userId: string, request: PlaceBid, receivedAt: number): Promise<BidReply> {
      let reply = rejectBid('SERVER_BUSY');
      try {
        await change(request.roomId, async (tx, room) => {
          const result = await placeBid(tx, room, userId, request, receivedAt);
          reply = result.reply;
          return result.changes;
        });
        return reply;
      } catch (error) {
        if (error instanceof AppError) {
          return rejectBid(error.code === 'ROOM_NOT_FOUND' ? 'NOT_IN_ROOM' : 'SERVER_BUSY');
        }
        // The same request ID arrived for two rooms at once.
        if (violates(error, 'bids_user_request_unique')) return rejectBid('DUPLICATE_REQUEST');
        throw error;
      }
    },

    setPaused: (roomId: string, userId: string, paused: boolean) =>
      change(roomId, async (tx, room) => {
        await requireHost(tx, room, userId);
        return (paused ? pauseMatch : resumeMatch)(tx, room, userId, Date.now());
      }),

    /** The item is named so that a late click cannot skip the one after it. */
    skip: (roomId: string, userId: string, matchItemId: string) =>
      change(roomId, async (tx, room) => {
        await requireHost(tx, room, userId);
        return skipItem(tx, room, matchItemId, Date.now());
      }),

    /** `receivedAt` is when the server first saw the request, before any waiting. */
    sell: (roomId: string, userId: string, stake: SellStake, receivedAt = Date.now()) =>
      change(roomId, async (tx, room) => {
        await requireSeat(tx, room, userId);
        return sell(tx, room, userId, stake, receivedAt);
      }),

    end: (roomId: string, userId: string) =>
      change(roomId, async (tx, room) => {
        await requireHost(tx, room, userId);
        return endMatch(tx, room, userId, Date.now());
      }),

    advance: (roomId: string, now?: number) =>
      change(roomId, (tx, room) => advanceMatch(tx, room, now ?? Date.now())),

    recover: (roomId: string, now?: number) =>
      change(roomId, (tx, room) => recoverMatch(tx, room, now ?? Date.now())),

    async listRunning() {
      const running = await db
        .select({ id: rooms.id })
        .from(rooms)
        .where(eq(rooms.status, 'IN_PROGRESS'));
      return running.map(({ id }) => id);
    },

    async results(matchId: string, userId: string) {
      await requireFinished(matchId, userId, 'viewer');
      const results = await db.transaction((tx) => loadResults(tx, matchId));
      if (!results) throw resultsNotFound();
      return results;
    },

    history: (userId: string, page: number) => listMatches(db, userId, page),

    async bidHistory(matchId: string, userId: string, page: number) {
      await requireFinished(matchId, userId, 'viewer');
      return listBids(db, matchId, page);
    },

    ledger: (userId: string, query: { page: number; matchId?: string | undefined }) =>
      listLedger(db, userId, query),

    async previewRematch(matchId: string, userId: string) {
      await requireFinished(matchId, userId, 'player');
      const room = await findRematch(matchId);
      return room ? ((await toPreviews([room]))[0] ?? null) : null;
    },

    /** The first player to ask opens a room with the same settings. The others join it. */
    async rematch(matchId: string, userId: string): Promise<RoomView> {
      const { name, visibility, config } = await requireFinished(matchId, userId, 'player');
      const open = await findRematch(matchId);
      if (open) return takeSeat(open.id, userId);
      const settings = { name, visibility, config: auctionConfigSchema.parse(config) };
      try {
        return await createRoom(userId, settings, matchId);
      } catch (error) {
        if (!violates(error, 'rooms_one_open_rematch')) throw error;
        const winner = await findRematch(matchId);
        if (!winner) throw error;
        return takeSeat(winner.id, userId);
      }
    },

    /** `isConnected` is read while the room is locked, so quick reconnects end in the right state. */
    syncPresence: (roomId: string, userId: string, isConnected: () => boolean) =>
      change(roomId, async (tx, room) => {
        const seat = (await seats(tx, room.id)).find((s) => s.userId === userId);
        const connected = isConnected();
        if (!seat) {
          const changed = await tx
            .update(roomSpectators)
            .set({ watching: connected })
            .where(
              and(
                eq(roomSpectators.roomId, roomId),
                eq(roomSpectators.userId, userId),
                not(eq(roomSpectators.watching, connected)),
              ),
            )
            .returning({ userId: roomSpectators.userId });
          return changed.length > 0 ? { type: 'spectators_changed', payload: {} } : null;
        }
        if (connected === (seat.disconnectedAt === null)) return null;
        await tx
          .update(roomMembers)
          .set({ disconnectedAt: connected ? null : sql`now()` })
          .where(eq(roomMembers.id, seat.id));
        return { type: 'participant_connection_changed', payload: { userId, connected } };
      }),

    /** After a restart nobody is connected until their browser says so. */
    async markEveryoneDisconnected() {
      await db
        .update(roomMembers)
        .set({ disconnectedAt: sql`now()` })
        .where(and(eq(roomMembers.active, true), isNull(roomMembers.disconnectedAt)));
      await db
        .update(roomSpectators)
        .set({ watching: false })
        .where(eq(roomSpectators.watching, true));
    },

    /** Applies the grace periods. Each change re-checks its reason once the room is locked. */
    async tidyRooms(now = new Date()) {
      const before = (ms: number) => new Date(now.getTime() - ms);
      const goneSince = (seat: { disconnectedAt: Date | null }, ms: number) =>
        seat.disconnectedAt !== null && seat.disconnectedAt < before(ms);
      const candidates = await db
        .selectDistinct({ id: rooms.id })
        .from(rooms)
        .innerJoin(roomMembers, eq(roomMembers.roomId, rooms.id))
        .where(
          and(
            inArray(rooms.status, [...LOBBY, ...RUNNING]),
            eq(roomMembers.active, true),
            or(
              and(
                eq(roomMembers.userId, rooms.hostUserId),
                lt(roomMembers.disconnectedAt, before(GRACE.hostMs)),
              ),
              and(
                not(eq(roomMembers.userId, rooms.hostUserId)),
                lt(roomMembers.disconnectedAt, before(GRACE.seatMs)),
              ),
            ),
          ),
        );
      for (const { id } of candidates) {
        await change(id, async (tx, room) => {
          if (!inLobby(room) && !isRunning(room)) return null;
          const all = await seats(tx, id);
          if (all.every((s) => goneSince(s, GRACE.emptyRoomMs))) {
            return isRunning(room)
              ? abandonMatch(tx, room, now.getTime())
              : closeRoom(tx, room, 'abandoned');
          }
          const host = all.find((s) => s.userId === room.hostUserId);
          const next = all.find((s) => s.userId !== room.hostUserId && !s.disconnectedAt);
          if (host && next && goneSince(host, GRACE.hostMs)) {
            await giveHost(tx, room, next.userId);
            return { type: 'host_changed', payload: { userId: next.userId, reason: 'host_away' } };
          }
          // During a match, absent players keep their seat until the end.
          const gone = inLobby(room)
            ? all.find((s) => s !== host && goneSince(s, GRACE.seatMs))
            : undefined;
          if (!gone) return null;
          // One person per pass. The next pass handles anyone else.
          await tx
            .update(roomMembers)
            .set({ active: false, leftAt: sql`now()` })
            .where(eq(roomMembers.id, gone.id));
          return { type: 'participant_left', payload: { userId: gone.userId, reason: 'away' } };
        });
      }
    },
  };
}
export type RoomService = ReturnType<typeof createRoomService>;
