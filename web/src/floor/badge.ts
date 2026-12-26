import { cn } from '@/lib/utils';
import type { Mood } from '../crew';

/** A name in a pixel picture: orange while they work, grey while they are not there. */
export const badge = (mood: Mood) =>
  cn(
    'pointer-events-none absolute z-1 -translate-1/2 bg-foreground px-1.5 py-0.5 text-[0.6875rem] leading-tight font-medium whitespace-nowrap text-background',
    mood === 'working' && 'bg-primary text-primary-foreground',
    mood === 'stuck' && 'bg-destructive',
    (mood === 'idle' || mood === 'away') && 'bg-muted-foreground',
  );
