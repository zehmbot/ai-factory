import { Box, FileType, Image, Music, X, type LucideIcon } from 'lucide-react';
import { givenLink } from './api';
import { isPicture, type Attachment } from './files';

/** By file ending. Everything else is a picture. */
const ICONS: Record<string, LucideIcon> = { glb: Box, mp3: Music, wav: Music, ogg: Music, ttf: FileType, otf: FileType, woff2: FileType };

function FilePicture({ name, picture }: { name: string; picture: string | null }) {
  const Icon = ICONS[name.split('.').at(-1)!.toLowerCase()] ?? Image;
  return picture ? (
    <img src={picture} alt="" className="size-10 shrink-0 bg-muted object-cover" />
  ) : (
    <span className="grid size-10 shrink-0 place-items-center bg-muted">
      <Icon className="size-4 text-clawd" />
    </span>
  );
}

const CHIP = 'flex min-w-0 max-w-full items-center gap-2 border bg-background text-xs text-foreground';

/** Files that go out with the next message. */
export const WaitingFiles = ({ files, onRemove }: { files: Attachment[]; onRemove: (file: Attachment) => void }) => (
  <ul aria-label="Files to send" className="flex max-h-32 flex-wrap gap-2 overflow-y-auto">
    {files.map((attachment) => (
      <li key={attachment.id} className={CHIP}>
        <FilePicture name={attachment.file.name} picture={attachment.preview} />
        <span className="max-w-36 truncate">{attachment.file.name}</span>
        <button
          type="button"
          aria-label={`Remove ${attachment.file.name}`}
          className="grid h-10 w-8 shrink-0 cursor-pointer place-items-center outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => onRemove(attachment)}
        >
          <X className="size-3.5" />
        </button>
      </li>
    ))}
  </ul>
);

/** Files that came with a message in the chat. */
export const SentFiles = ({ projectId, names }: { projectId: string; names: string[] }) => (
  <ul aria-label="Files" className="flex flex-wrap items-end justify-end gap-2">
    {names.map((name) => (
      <li key={name} className={CHIP}>
        {isPicture(name) ? (
          <a href={givenLink(projectId, name)} target="_blank" rel="noreferrer" title={`Open ${name}`}>
            <img src={givenLink(projectId, name)} alt={name} className="max-h-40 min-h-10 min-w-10 bg-muted object-contain" />
          </a>
        ) : (
          <>
            <FilePicture name={name} picture={null} />
            <span className="truncate pr-3">{name}</span>
          </>
        )}
      </li>
    ))}
  </ul>
);
