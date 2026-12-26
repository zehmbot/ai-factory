import { OctagonX, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Project, Stop } from '../../server/project.ts';
import { retry } from './api';
import { clock, stopOf, whoStopped, WHY_STOPPED } from './crew';
import { ErrorText } from './ErrorText';
import { waitUntil } from './estimate';
import { useAction } from './useAction';
import { useNow } from './useNow';

/** When a stopped worker goes on, or that they need the user. */
export function GoesOn({ stop: { retryAt } }: { stop: Stop }) {
  const now = useNow();
  return <>{retryAt ? `Continues ${waitUntil(retryAt, now)}` : 'Waiting for you'}</>;
}

/** Tells the user at the top of the page who stopped, why, and what happens next. */
export function StoppedNotice({ project }: { project: Project }) {
  const { busy, error, run } = useAction();
  const stop = stopOf(project);
  if (!stop) return null;
  const isPaused = project.problem !== null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-destructive bg-destructive/10 px-4 py-3 text-sm">
      <OctagonX className="size-6 shrink-0 text-destructive" />
      <div className="flex-1 basis-64">
        <p role="alert" className="font-semibold">
          {whoStopped(project)} stopped: {WHY_STOPPED[stop.reason].toLowerCase()}
        </p>
        <p className="wrap-anywhere">{stop.message}</p>
        {stop.retryAt && (
          <p className="font-medium">
            <GoesOn stop={stop} />, by itself ({clock(stop.retryAt)}).
          </p>
        )}
        {!isPaused && <p className="text-muted-foreground">You can try again once their colleagues finish.</p>}
      </div>
      <ErrorText>{error}</ErrorText>
      {isPaused && (
        <Button disabled={busy} onClick={() => run(() => retry(project.id))}>
          <RotateCw />
          {stop.retryAt ? 'Try now' : 'Try again'}
        </Button>
      )}
    </div>
  );
}
