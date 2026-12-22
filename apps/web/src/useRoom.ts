import {
  type JoinChannelReply,
  roomEventSchema,
  roomEventTypes,
  type RoomView,
  roomViewSchema,
} from '@auction/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { meQuery } from './api.ts';

export type Connection = 'connecting' | 'live' | 'reconnecting';

interface RoomState {
  room: RoomView | null;
  connection: Connection;
  /** Set when the server refuses this room, for example because it has closed. */
  refusal: string | null;
  /** Why this player is no longer in the room. */
  departure: string | null;
}

const start: RoomState = { room: null, connection: 'connecting', refusal: null, departure: null };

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

  useEffect(() => {
    const socket = io({
      path: '/api/live-socket',
      transports: ['websocket'],
      forceNew: true,
      reconnectionDelayMax: 3_000,
    });
    socketRef.current = socket;

    const enter = () => {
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
            receive(roomViewSchema.parse(reply.room));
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
      setState((now) => ({ ...now, connection: 'reconnecting' }));
      if (error.message === 'NOT_SIGNED_IN') {
        void queryClient.invalidateQueries({ queryKey: meQuery.queryKey });
      }
      // Refusals by the server, unlike network failures, are not retried automatically.
      if (!socket.active) setTimeout(() => socketRef.current === socket && socket.connect(), 3_000);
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
      socketRef.current = null;
      socket.disconnect();
    };
  }, [roomId, userId, receive, queryClient]);

  const reconnect = useCallback(() => socketRef.current?.disconnect().connect(), []);
  return { ...state, receive, reconnect };
}
