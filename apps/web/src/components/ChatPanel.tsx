import { CHAT_MAX_LENGTH, type ChatMessage, type ChatReply } from '@auction/shared';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useMe } from '../useMe.ts';
import { controlClass } from './Form.tsx';
import { type ChosenPerson, OptionsButton } from './PersonDialog.tsx';
import { SendIcon } from './icons.tsx';
import { Notice, secondaryButton } from './ui.tsx';

export function ChatPanel({
  messages,
  live,
  muted,
  sendChat,
  onChoose,
}: {
  messages: ChatMessage[];
  live: boolean;
  muted: boolean;
  sendChat: (text: string) => Promise<ChatReply>;
  onChoose: (person: ChosenPerson) => void;
}) {
  const me = useMe();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  useEffect(() => {
    // Follows new messages, unless the reader has scrolled up.
    if (list.current && atEnd.current) list.current.scrollTop = list.current.scrollHeight;
  }, [messages]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    setFailure('');
    const reply = await sendChat(text);
    setSending(false);
    if (reply.ok) setText('');
    else setFailure(reply.message);
  }

  return (
    <section className="panel space-y-3 p-4 sm:p-5" aria-label="Chat">
      <h2 className="text-lg">Live chat</h2>
      {messages.length === 0 && <p className="text-muted">No messages yet.</p>}
      <div
        ref={list}
        role="log"
        aria-label="Messages"
        tabIndex={0}
        className={`max-h-72 overflow-y-auto ${messages.length === 0 ? 'sr-only' : ''}`}
        onScroll={({ currentTarget: e }) => {
          atEnd.current = e.scrollHeight - e.scrollTop - e.clientHeight < 40;
        }}
      >
        <ol>
          {messages.map(({ id, userId, displayName, text: body }) => (
            <li key={id} className="flex min-h-11 items-start gap-2 py-1">
              <p className="min-w-0 flex-1 py-1.5 break-words">
                <strong>{userId === me.id ? 'You' : displayName}:</strong> {body}
              </p>
              {userId !== me.id && (
                <OptionsButton
                  name={displayName}
                  onClick={() => onChoose({ userId, displayName, message: { id, text: body } })}
                />
              )}
            </li>
          ))}
        </ol>
      </div>
      {muted ? (
        <p className="text-gold">The host muted you in this room.</p>
      ) : (
        <form onSubmit={(event) => void submit(event)} className="grid grid-cols-[1fr_auto] gap-2">
          <input
            aria-label="Message"
            placeholder="Message"
            autoComplete="off"
            maxLength={CHAT_MAX_LENGTH}
            className={controlClass}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <button
            type="submit"
            aria-label="Send"
            className={`${secondaryButton} px-3!`}
            disabled={!live || sending || text.trim() === ''}
          >
            <SendIcon className="size-5" />
          </button>
        </form>
      )}
      {failure && <Notice kind="bad">{failure}</Notice>}
    </section>
  );
}
