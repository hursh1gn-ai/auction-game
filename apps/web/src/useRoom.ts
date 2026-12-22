import {
  type BidReply,
  bidReplySchema,
  type ChatMessage,
  chatHistorySchema,
  chatMessageSchema,
  chatReplySchema,
  type ChatReply,
  type JoinChannelReply,
  type PlaceBid,
  roomEventSchema,
  roomEventTypes,
  type RoomView,
  roomViewSchema,
} from '@auction/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { api, meQuery } from './api.ts';

export type Connection = 'connecting' | 'live' | 'reconnecting';

interface RoomState {
  room: RoomView | null;
  connection: Connection;
  /** Set when the server refuses this room, for example because it has closed. */
  refusal: string | null;
  /** Why this player is no longer in the room. */
  departure: string | null;
  /** Milliseconds to add to this device's clock to get the server's. */
  clockOffset: number;
  /** Oldest first. */
  chat: ChatMessage[];
}

const start: RoomState = {
  room: null,
  connection: 'connecting',
  refusal: null,
  departure: null,
  clockOffset: 0,
  chat: [],
};

/** Unlike crypto.randomUUID, this also works on a plain http address in a home network. */
function createRequestId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

/** Asks for the server's time a few times and trusts the quickest answer most. */
async function measureClockOffset(socket: Socket) {
  let best = { roundTrip: Infinity, offset: 0 };
  for (let n = 0; n < 3; n++) {
    const sent = Date.now();
    const serverTime: number = await socket.timeout(5_000).emitWithAck('server_time');
    const roundTrip = Date.now() - sent;
    if (roundTrip < best.roundTrip) {
      best = { roundTrip, offset: serverTime + roundTrip / 2 - Date.now() };
    }
  }
  return best.offset;
}

/** Follows one room live. Give the component a new key to follow another room. The server's state always wins; nothing is assumed in advance. */
export function useRoom(roomId: string, userId: string) {
  const [state, setState] = useState(start);
  const socketRef = useRef<Socket | null>(null);
  const queryClient = useQueryClient();

  /** Newer states replace older ones. Late or repeated ones are ignored. */
  const receive = useCallback((next: RoomView) => {
    setState((now) =>
      now.departure || (now.room && now.room.sequence >= next.sequence)
        ? now
        : { ...now, room: next },
    );
  }, []);

  /** Loads the saved messages, and keeps any that arrived in the meantime. */
  const loadChat = useCallback(async () => {
    try {
      const { messages } = await api(`/rooms/${roomId}/chat`, chatHistorySchema);
      const newest = messages.at(-1)?.sentAt ?? '';
      setState((now) => ({
        ...now,
        chat: [...messages, ...now.chat.filter((m) => m.sentAt > newest)],
      }));
    } catch {
      // Chat is extra. The room works without it, and the next connection tries again.
    }
  }, [roomId]);

  useEffect(() => {
    const socket = io({
      path: '/api/live-socket',
      transports: ['websocket'],
      forceNew: true,
      reconnectionDelayMax: 3_000,
    });
    socketRef.current = socket;

    const syncClock = () => {
      if (!socket.connected) return;
      measureClockOffset(socket).then(
        (clockOffset) => setState((now) => ({ ...now, clockOffset })),
        () => {}, // The last measurement stays in use until the next one.
      );
    };
    const clockTimer = setInterval(syncClock, 30_000);

    const enter = () => {
      syncClock();
      socket
        .timeout(5_000)
        .emitWithAck('join_room', { roomId })
        .then(
          (reply: JoinChannelReply) => {
            if (!reply.ok) {
              setState((now) => ({ ...now, refusal: reply.message }));
              socket.disconnect();
              return;
            }
            const joined = roomViewSchema.parse(reply.room);
            receive(joined);
            const seated = joined.participants.some((p) => p.userId === userId);
            if (seated && joined.config.allowChat) void loadChat();
            setState((now) => ({ ...now, connection: 'live' }));
          },
          // No answer. Start the connection again.
          () => {
            if (socket.connected) socket.disconnect().connect();
          },
        );
    };
    socket.on('connect', enter);
    socket.on('disconnect', (reason) => {
      setState((now) => ({ ...now, connection: 'reconnecting' }));
      // The server ends connections when a session changes, and the client does not retry those.
      if (reason === 'io server disconnect') socket.connect();
    });
    socket.on('connect_error', (error) => {
      if (error.message === 'TOO_MANY_TABS') {
        const refusal = 'The game is open in too many tabs. Close some, then reload this page.';
        setState((now) => ({ ...now, refusal }));
        return;
      }
      setState((now) => ({ ...now, connection: 'reconnecting' }));
      if (error.message === 'NOT_SIGNED_IN') {
        void queryClient.invalidateQueries({ queryKey: meQuery.queryKey });
      }
      // Refusals by the server, unlike network failures, are not retried automatically.
      if (!socket.active) setTimeout(() => socketRef.current === socket && socket.connect(), 3_000);
    });
    socket.on('chat_message', (input: unknown) => {
      const message = chatMessageSchema.parse(input);
      setState((now) =>
        now.chat.some((m) => m.id === message.id)
          ? now
          : { ...now, chat: [...now.chat, message].slice(-100) },
      );
    });
    socket.on('chat_hidden', ({ id }: { id: string }) => {
      setState((now) => ({ ...now, chat: now.chat.filter((m) => m.id !== id) }));
    });
    for (const type of roomEventTypes) {
      socket.on(type, (message: unknown) => {
        const { payload, room } = roomEventSchema.parse(message);
        const left = type === 'participant_left' && payload['userId'] === userId;
        if (left || type === 'room_closed') {
          setState((now) => ({ ...now, departure: String(payload['reason']) }));
          socket.disconnect();
        } else {
          receive(room);
        }
      });
    }
    return () => {
      clearInterval(clockTimer);
      socketRef.current = null;
      socket.disconnect();
    };
  }, [roomId, userId, receive, loadChat, queryClient]);

  const reconnect = useCallback(() => socketRef.current?.disconnect().connect(), []);

  /** If no answer comes, asks again with the same ID, which can never place a second bid. */
  const placeBid = useCallback(
    async (matchItemId: string, amount: number): Promise<BidReply> => {
      const request: PlaceBid = {
        roomId,
        matchItemId,
        amount,
        clientRequestId: createRequestId(),
      };
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const reply = await socketRef.current?.timeout(3_000).emitWithAck('place_bid', request);
          if (reply) return bidReplySchema.parse(reply);
        } catch {
          // Ask again.
        }
      }
      const message = 'No answer from the server. Check the highest bid before you try again.';
      return { ok: false, code: 'SERVER_BUSY', message };
    },
    [roomId],
  );

  const sendChat = useCallback(
    async (text: string): Promise<ChatReply> => {
      try {
        const reply = await socketRef.current
          ?.timeout(5_000)
          .emitWithAck('send_chat', { roomId, text });
        if (reply) return chatReplySchema.parse(reply);
      } catch {
        // Falls through to the message below.
      }
      return { ok: false, message: 'No answer from the server. Check if your message was sent.' };
    },
    [roomId],
  );

  /** After blocking someone, or changing your mind. */
  const refreshChat = useCallback(
    (withoutUserId: string) => {
      setState((now) => ({ ...now, chat: now.chat.filter((m) => m.userId !== withoutUserId) }));
      void loadChat();
    },
    [loadChat],
  );
  return { ...state, receive, reconnect, placeBid, sendChat, refreshChat };
}
