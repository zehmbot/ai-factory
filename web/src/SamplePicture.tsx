import { Brush, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { stageOf, type Project } from '../../server/project.ts';
import { makeSample, sampleLink } from './api';
import { ErrorText } from './ErrorText';
import { TimeLeft } from './TimeLeft';
import { useAction } from './useAction';

/** Shows how the game could look, before it is built. */
export function SamplePicture({ project }: { project: Project }) {
  const { busy, error, run } = useAction();
  const { id, sample, workers } = project;
  const inMeeting = stageOf(project) === 'meeting';
  const picture = sample?.pictureAt ? sampleLink(id, sample.pictureAt) : null;
  const isWorking = sample?.status === 'working';
  if (!picture && !inMeeting) return null;

  const make = () => run(() => makeSample(id));
  const { pace } = workers.art;
  return (
    <div className="flex flex-col gap-2">
      {picture ? (
        <a href={picture} target="_blank" rel="noreferrer" title="Open the sample picture">
          <img src={picture} alt="A sample of how the game could look" className="aspect-video max-h-72 w-full border object-cover" />
        </a>
      ) : (
        isWorking && (
          <div className="grid h-28 w-full animate-pulse place-items-center border bg-muted motion-reduce:animate-none">
            <Brush className="size-8 text-clawd" />
          </div>
        )
      )}
      {isWorking && (
        <p className="text-sm">
          The Technical Artist is making {picture ? 'a new' : 'a'} sample picture.{' '}
          <span className="text-muted-foreground">
            {pace && (
              <>
                <TimeLeft pace={pace} />.{' '}
              </>
            )}
            You can also approve without waiting for it.
          </span>
        </p>
      )}
      {inMeeting && sample?.status === 'ready' && (
        <p className="text-sm text-muted-foreground">
          This is a quick sample, not the final game. Want it darker, softer or more retro? Tell the team in the chat.
        </p>
      )}
      {inMeeting && sample?.status === 'failed' && (
        <p className="text-sm">The sample picture didn’t work out. {sample.problem}</p>
      )}
      {inMeeting && (!sample || sample.status === 'failed') && (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" disabled={busy} onClick={make}>
            {sample ? <RotateCw /> : <Brush />}
            {sample ? 'Try again' : 'Show me a sample picture'}
          </Button>
          <p className="text-xs text-muted-foreground">Takes a few minutes and uses some of your Claude plan.</p>
        </div>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
