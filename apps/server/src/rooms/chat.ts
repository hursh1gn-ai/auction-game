import { type Database, schema } from '@auction/database';
import { auctionConfigSchema, type ChatMessage } from '@auction/shared';
import { and, desc, eq, notInArray } from 'drizzle-orm';
import { AppError } from '../errors.ts';

const { chatMessages, roomMembers, rooms, userBlocks, users } = schema;
const HISTORY = 50;
const CLOSED = ['COMPLETED', 'CANCELLED'];

/** Chat never locks a room, so it cannot hold up a bid. */
export function createChat({ db }: Database) {
  /** Players only. Spectators cannot read the chat or write in it. */
  async function requireChat(roomId: string, userId: string) {
    const [found] = await db
      .select({ room: rooms, muted: roomMembers.muted, user: users })
      .from(roomMembers)
      .innerJoin(rooms, eq(roomMembers.roomId, rooms.id))
      .innerJoin(users, eq(roomMembers.userId, users.id))
      .where(
        and(
          eq(roomMembers.roomId, roomId),
          eq(roomMembers.userId, userId),
          eq(roomMembers.active, true),
        ),
      );
    if (!found || CLOSED.includes(found.room.status)) {
      throw new AppError(404, 'ROOM_NOT_FOUND', 'You are not in this room.');
    }
    if (!auctionConfigSchema.parse(found.room.config).allowChat) {
      throw new AppError(409, 'CHAT_OFF', 'Chat is off in this room.');
    }
    return found;
  }

  return {
    /** Saves a message, and names the people who should not receive it. */
    async send(roomId: string, userId: string, text: string) {
      const { user, muted } = await requireChat(roomId, userId);
      if (user.status !== 'ACTIVE') {
        throw new AppError(403, 'ACCOUNT_BLOCKED', 'This account cannot be used right now.');
      }
      if (muted) throw new AppError(403, 'CHAT_MUTED', 'The host muted you in this room.');
      if (user.chatMutedUntil && user.chatMutedUntil > new Date()) {
        throw new AppError(403, 'CHAT_MUTED', 'A moderator has muted you for now.');
      }
      const [saved] = await db
        .insert(chatMessages)
        .values({ roomId, userId, body: text })
        .returning();
      if (!saved) throw new Error('The message was not saved');
      const blockers = await db
        .select({ id: userBlocks.blockerId })
        .from(userBlocks)
        .where(eq(userBlocks.blockedId, userId));
      const message: ChatMessage = {
        id: saved.id,
        userId,
        displayName: user.displayName,
        text,
        sentAt: saved.createdAt.toISOString(),
      };
      return { message, hiddenFrom: blockers.map((b) => b.id) };
    },

    /** The latest messages, oldest first. */
    async history(roomId: string, userId: string): Promise<ChatMessage[]> {
      await requireChat(roomId, userId);
      const blocked = db
        .select({ id: userBlocks.blockedId })
        .from(userBlocks)
        .where(eq(userBlocks.blockerId, userId));
      const rows = await db
        .select({ message: chatMessages, displayName: users.displayName })
        .from(chatMessages)
        .innerJoin(users, eq(chatMessages.userId, users.id))
        .where(
          and(
            eq(chatMessages.roomId, roomId),
            eq(chatMessages.hidden, false),
            notInArray(chatMessages.userId, blocked),
          ),
        )
        .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
        .limit(HISTORY);
      return rows.reverse().map(({ message, displayName }) => ({
        id: message.id,
        userId: message.userId,
        displayName,
        text: message.body,
        sentAt: message.createdAt.toISOString(),
      }));
    },
  };
}
export type Chat = ReturnType<typeof createChat>;
