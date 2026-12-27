import { ArrowUp, Paperclip } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { CardContent, CardFooter } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { Message } from '../../server/project.ts';
import { NAMES } from './crew';
import { ErrorText } from './ErrorText';
import { SentFiles, WaitingFiles } from './FileChips';
import { FILE_INPUT, FILE_TYPES, chooseFiles, useAttachments, useFileDrop } from './files';
import { useAction } from './useAction';

/** Keeps the newest message in view, both when one arrives and when the list changes size. */
function followNewest(list: HTMLDivElement) {
  const scrollToEnd = () => list.scrollTo({ top: list.scrollHeight });
  const size = new ResizeObserver(scrollToEnd);
  const messages = new MutationObserver(scrollToEnd);
  size.observe(list);
  messages.observe(list, { childList: true });
  // Pictures in messages take up room only once they have loaded.
  list.addEventListener('load', scrollToEnd, { capture: true });
  return () => {
    list.removeEventListener('load', scrollToEnd, { capture: true });
    size.disconnect();
    messages.disconnect();
  };
}

type Props = {
  projectId: string;
  label: string;
  chat: Message[];
  /** Shown under the last message while an answer is on its way. */
  waiting: string | false;
  empty: string;
  /** Who reads it, such as "the team". */
  to: string;
  placeholder: string;
  onSend: (text: string, files: string[]) => Promise<unknown>;
};

/** A conversation with the crew, with files. */
export function Chat({ projectId, label, chat, waiting, empty, to, placeholder, onSend }: Props) {
  const [text, setText] = useState('');
  const { busy, error, run } = useAction();
  const { attachments, add, remove, clear, upload } = useAttachments();
  const dragging = useFileDrop(add);
  const isEmpty = !text.trim() && attachments.length === 0;

  const send = () =>
    run(async () => {
      await onSend(text, await upload(projectId));
      setText('');
      clear();
    });

  return (
    <>
      <CardContent className="flex min-h-0 flex-1 flex-col border-t px-0">
        {/* oxlint-disable jsx-a11y/no-noninteractive-tabindex -- lets the keyboard scroll it */}
        <div
          ref={followNewest}
          role="log"
          aria-label={label}
          tabIndex={0}
          className="flex max-h-96 min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset lg:max-h-none"
        >
          {/* oxlint-enable jsx-a11y/no-noninteractive-tabindex */}
          {chat.length === 0 && <p className="text-muted-foreground">{empty}</p>}
          {chat.map(({ who, text: said, files }, i) => (
            // oxlint-disable-next-line react/no-array-index-key -- the chat only grows at the end
            <div key={i} className={cn('flex max-w-[90%] flex-col gap-1', who === 'you' && 'items-end self-end')}>
              <span className="text-xs text-muted-foreground">{who === 'you' ? 'You' : NAMES[who]}</span>
              {files && <SentFiles projectId={projectId} names={files} />}
              {said && (
                <p
                  className={cn(
                    'bg-muted px-3 py-2 leading-relaxed wrap-anywhere whitespace-pre-line',
                    who === 'you' && 'bg-primary text-primary-foreground',
                  )}
                >
                  {said}
                </p>
              )}
            </div>
          ))}
          {waiting && <p className="text-muted-foreground">{waiting}</p>}
        </div>
      </CardContent>
      <CardFooter className={cn('flex-col items-stretch gap-2 p-3', dragging && 'bg-primary/10 ring-2 ring-primary ring-inset')}>
        {dragging && <p className="text-sm font-medium">Drop your files to give them to {to}.</p>}
        {attachments.length > 0 && (
          <>
            <WaitingFiles files={attachments} onRemove={remove} />
            <p className="text-xs text-muted-foreground">
              By sending files, you confirm that you’re allowed to use them. Tell {to} what they’re for.
            </p>
          </>
        )}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <input
            id={FILE_INPUT}
            type="file"
            multiple
            hidden
            accept={FILE_TYPES}
            onChange={(e) => {
              add(e.target.files!);
              // Lets the user choose the same file again.
              e.target.value = '';
            }}
          />
          <Button variant="outline" size="icon" aria-label="Add files" title="Add files" onClick={chooseFiles}>
            <Paperclip />
          </Button>
          <Input
            aria-label={`Message to ${to}`}
            placeholder={placeholder}
            className="bg-background"
            value={text}
            maxLength={5000}
            onChange={(e) => setText(e.target.value)}
            onPaste={(e) => add(e.clipboardData.files)}
          />
          <Button type="submit" size="icon" aria-label="Send" title="Send" disabled={busy || isEmpty}>
            <ArrowUp />
          </Button>
        </form>
        <ErrorText>{error}</ErrorText>
      </CardFooter>
    </>
  );
}
