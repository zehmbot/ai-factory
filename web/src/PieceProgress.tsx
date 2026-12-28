import { Check, Clock, Eye, LoaderCircle, MessageSquare, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { hasUnread, type ArtPiece } from '../../server/project.ts';

type Piece = Pick<ArtPiece, 'status' | 'making' | 'chat' | 'answered'>;
type Look = { label: string; Icon: LucideIcon; className?: string };

function lookOf(piece: Piece): Look {
  if (piece.making) return { label: 'Working on it', Icon: LoaderCircle, className: '[&>svg]:animate-spin motion-reduce:[&>svg]:animate-none' };
  if (hasUnread(piece)) return { label: 'Reads your message next', Icon: MessageSquare };
  if (piece.status === 'approved') return { label: 'Approved', Icon: Check };
  if (piece.status === 'ready') return { label: 'Needs you', Icon: Eye, className: 'text-clawd font-medium' };
  return { label: 'Not started', Icon: Clock };
}

/** How far a model or sound is. */
export function Progress({ piece }: { piece: Piece }) {
  const { label, Icon, className } = lookOf(piece);
  return (
    <span className={cn('flex items-center gap-1 text-xs text-muted-foreground [&>svg]:size-3 [&>svg]:shrink-0', className)}>
      <Icon />
      {label}
    </span>
  );
}
