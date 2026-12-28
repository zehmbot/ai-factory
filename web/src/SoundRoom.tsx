import { Check, CheckCheck, FastForward, Play, Square, Volume2, VolumeX } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { hasUnread, isReadyForYou, type Project, type SoundPiece } from '../../server/project.ts';
import { approveMade, leaveSoundsToTeam, sendAbout, soundLink } from './api';
import { Chat } from './Chat';
import { ErrorText } from './ErrorText';
import { Progress } from './PieceProgress';
import { ProjectPage } from './ProjectPage';
import { TimeLeft } from './TimeLeft';
import { useAction } from './useAction';
import { usePlayer } from './usePlayer';

const GROUPS = [
  { kind: 'effect', title: 'Effects' },
  { kind: 'music', title: 'Music' },
] as const;

/** Where the user listens to every sound, and agrees on it with the Sound Designer. */
export function SoundRoom({ project }: { project: Project }) {
  const build = project.build!;
  const sounds = build.sounds!;
  const [chosen, setChosen] = useState<string | null>(null);
  const piece = sounds.find(({ name }) => name === chosen) ?? sounds.find(isReadyForYou) ?? sounds[0]!;
  const ready = sounds.filter(isReadyForYou);
  const { busy, error, run } = useAction();
  const { playing, play, stop, setVolume } = usePlayer();
  const { pace } = project.workers.sound;

  return (
    <ProjectPage
      project={project}
      action={
        sounds.some(({ status }) => status !== 'approved') &&
        !build.soundsAlone && (
          <Button
            variant="outline"
            disabled={busy}
            title="Approves what is ready, and lets the Sound Designer finish the rest alone"
            onClick={() => run(() => leaveSoundsToTeam(project.id))}
          >
            <FastForward />
            Let the team finish the sounds
          </Button>
        )
      }
      className="grid auto-rows-max grid-cols-1 gap-4 bg-muted/50 lg:grid-cols-[1.3fr_1fr] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden"
    >
      <Card className="min-h-0">
        <CardHeader>
          <CardTitle>
            <h2>Sounds</h2>
          </CardTitle>
          <CardDescription>
            Play an effect several times: most have a few versions. Choose a sound to talk about it.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto">
          {sounds.some(({ making }) => making) && (
            <p className="text-sm">
              The Sound Designer is working.{' '}
              {pace && (
                <span className="text-muted-foreground">
                  <TimeLeft pace={pace} />.
                </span>
              )}
            </p>
          )}
          <ErrorText>{error}</ErrorText>
          {GROUPS.map(({ kind, title }) => {
            const pieces = sounds.filter((one) => one.kind === kind);
            if (pieces.length === 0) return null;
            return (
              <section key={kind} aria-labelledby={`sounds-${kind}`} className="flex flex-col gap-2">
                <h3 id={`sounds-${kind}`} className="text-sm font-medium">
                  {title}
                </h3>
                <ul className="border">
                  {pieces.map((one) => (
                    <SoundRow
                      key={one.name}
                      projectId={project.id}
                      piece={one}
                      isChosen={one === piece}
                      onChoose={() => setChosen(one.name)}
                      isPlaying={playing === one.name}
                      onPlay={(links, volumes) => run(() => play(one.name, links, volumes))}
                      onStop={stop}
                      onVolume={setVolume}
                      busy={busy}
                      onApprove={() => run(() => approveMade(project.id, 'sounds', [one]))}
                    />
                  ))}
                </ul>
              </section>
            );
          })}
        </CardContent>
        {ready.length > 1 && (
          <CardContent className="border-t pt-4">
            <Button disabled={busy} onClick={() => run(() => approveMade(project.id, 'sounds', ready))}>
              <CheckCheck />
              Approve all {ready.length} that are ready
            </Button>
          </CardContent>
        )}
      </Card>
      <Card className="min-h-0 gap-0 pt-4">
        <CardHeader className="pb-3">
          <CardTitle>
            <h2 className="first-letter:uppercase">{piece.title}</h2>
          </CardTitle>
          <CardDescription>{piece.details}</CardDescription>
        </CardHeader>
        {/* The key starts a new conversation for each sound. */}
        <Chat
          key={piece.name}
          projectId={project.id}
          label={`Conversation about ${piece.title}`}
          chat={piece.chat}
          waiting={hasUnread(piece) && (piece.making ? 'The Sound Designer is working on it…' : 'The Sound Designer reads this next.')}
          empty="Tell the Sound Designer how it should sound. Simple words are fine: heavier, shorter, less metallic. You can also add a sound file of your own."
          to="the Sound Designer"
          placeholder={piece.status === 'waiting' ? 'Describe how it should sound' : 'Ask for a change'}
          onSend={(text, files) => sendAbout(project.id, 'sounds', piece.name, text, files)}
        />
      </Card>
    </ProjectPage>
  );
}

type RowProps = {
  projectId: string;
  piece: SoundPiece;
  isChosen: boolean;
  onChoose: () => void;
  isPlaying: boolean;
  onPlay: (links: string[], volumes?: number[]) => void;
  onStop: () => void;
  onVolume: (layer: number, volume: number) => void;
  busy: boolean;
  onApprove: () => void;
};

/** "theme-battle.ogg" of the piece "theme" is its layer "battle". */
const layerName = ({ name }: SoundPiece, file: string) => file.slice(name.length + 1).replace(/\.\w+$/, '') || 'music';

function SoundRow({ projectId, piece, isChosen, onChoose, isPlaying, onPlay, onStop, onVolume, busy, onApprove }: RowProps) {
  const { title, kind, files } = piece;
  /** The version that plays next. */
  const next = useRef(0);
  const [off, setOff] = useState<string[]>([]);
  const isMusic = kind === 'music';
  const volumes = files.map((file) => (off.includes(file) ? 0 : 1));

  const press = () => {
    onChoose();
    if (isMusic && isPlaying) onStop();
    else if (isMusic) onPlay(files.map((_, i) => soundLink(projectId, piece, i)), volumes);
    else onPlay([soundLink(projectId, piece, next.current++ % files.length)]);
  };
  const switchLayer = (i: number) => {
    const file = files[i]!;
    const turnOff = !off.includes(file);
    setOff(turnOff ? [...off, file] : off.filter((one) => one !== file));
    onVolume(i, turnOff ? 0 : 1);
  };

  const canPlay = files.length > 0 && !piece.making;
  const isStop = isMusic && isPlaying;
  return (
    <li className={cn('flex flex-wrap items-center gap-3 bg-background p-2 not-last:border-b', isChosen && 'bg-muted')}>
      <Button
        variant={isPlaying ? 'default' : 'outline'}
        size="icon"
        disabled={!canPlay}
        aria-label={`${isStop ? 'Stop' : 'Play'} ${title}`}
        title={isStop ? 'Stop' : 'Play'}
        onClick={press}
      >
        {isStop ? <Square /> : <Play />}
      </Button>
      <button
        type="button"
        aria-current={isChosen}
        onClick={onChoose}
        className="flex min-w-32 flex-1 cursor-pointer flex-col gap-0.5 py-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="text-sm font-medium first-letter:uppercase">{title}</span>
        <Progress piece={piece} />
      </button>
      {isReadyForYou(piece) && (
        <Button size="sm" variant="outline" disabled={busy} aria-label={`Approve ${title}`} onClick={onApprove}>
          <Check />
          Approve
        </Button>
      )}
      {isMusic && files.length > 1 && (
        <fieldset className="flex w-full flex-wrap gap-1.5 pl-11">
          <legend className="sr-only">Layers of {title}</legend>
          {files.map((file, i) => (
            <Button key={file} size="sm" variant={off.includes(file) ? 'outline' : 'default'} aria-pressed={!off.includes(file)} onClick={() => switchLayer(i)}>
              {off.includes(file) ? <VolumeX /> : <Volume2 />}
              <span className="first-letter:uppercase">{layerName(piece, file)}</span>
            </Button>
          ))}
        </fieldset>
      )}
    </li>
  );
}
