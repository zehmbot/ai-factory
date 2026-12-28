import { Brush, Check, Columns2, ExternalLink, FastForward, Grid2x2, LayoutPanelTop, Rotate3d } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { hasUnread, isReadyForYou, type ArtPiece, type Project, type ScreenPiece } from '../../server/project.ts';
import {
  approveArt, approveMade, leaveArtToTeam, liveScreenLink, modelFileLink, modelLink, screenLink, sendAbout, sendAboutArt,
} from './api';
import { Chat } from './Chat';
import { ErrorText } from './ErrorText';
import { Progress } from './PieceProgress';
import { ProjectPage } from './ProjectPage';
import { TimeLeft } from './TimeLeft';
import { useAction } from './useAction';

/** Only loaded in this room, because drawing in 3D takes a lot of code. */
const ModelViewer = lazy(() => import('./ModelViewer'));

/** What can be open in the room: a 3D model, or a screen of the game. */
type Open = { kind: 'model'; piece: ArtPiece } | { kind: 'screen'; piece: ScreenPiece };

const keyOf = ({ kind, piece }: Open) => `${kind} ${piece.name}`;

const TALK = {
  model: {
    title: 'Technical Artist',
    who: 'the artist',
    busy: 'The artist is working on it…',
    next: 'The artist reads this next.',
    empty: 'Tell the artist how you want it, or add reference pictures. They read it before they start.',
  },
  screen: {
    title: 'UI Designer',
    who: 'the UI Designer',
    busy: 'The UI Designer is working on it…',
    next: 'The UI Designer reads this next.',
    empty: 'Tell the UI Designer how you want it, or add pictures of game screens you like. They read it before they start.',
  },
};

/** Where the user agrees on each model and screen before the game is built around them. */
export function ArtRoom({ project }: { project: Project }) {
  const { art = [], screens = [], artAlone, screensAlone } = project.build!;
  const models = art.map((piece): Open => ({ kind: 'model', piece }));
  const all = [...models, ...screens.map((piece): Open => ({ kind: 'screen', piece }))];
  const [chosen, setChosen] = useState<string | null>(null);
  const open =
    all.find((one) => keyOf(one) === chosen) ??
    all.find(({ piece }) => isReadyForYou(piece)) ??
    all.find(({ piece }) => piece.making) ??
    all[0]!;
  const { kind, piece } = open;
  const talk = TALK[kind];
  const isOpenWork = all.some(({ piece: { status } }) => status !== 'approved') && !(artAlone && screensAlone);
  const groups = [
    { title: 'Models', pieces: models },
    { title: 'Screens', pieces: all.slice(models.length) },
  ].filter(({ pieces }) => pieces.length > 0);
  return (
    <ProjectPage
      project={project}
      action={isOpenWork && <LeaveToTeam project={project} />}
      className="grid auto-rows-max grid-cols-1 gap-4 bg-muted/50 lg:grid-cols-[13rem_1.25fr_1fr] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden"
    >
      <div className="flex min-h-0 flex-col gap-4 lg:overflow-y-auto">
        {groups.map(({ title, pieces }) => (
          <nav key={title} aria-label={title}>
            <h2 className="mb-1.5 text-xs font-medium text-muted-foreground">{title}</h2>
            <ul className="flex gap-2 overflow-x-auto lg:flex-col">
              {pieces.map((one) => (
                <li key={keyOf(one)} className="shrink-0">
                  <PieceButton project={project} open={one} isOpen={keyOf(one) === keyOf(open)} onOpen={() => setChosen(keyOf(one))} />
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      {/* The keys start a new conversation and picture for each piece. */}
      {kind === 'model' ? (
        <Piece key={keyOf(open)} project={project} piece={piece} onApproved={() => setChosen(null)} />
      ) : (
        <Screen key={keyOf(open)} project={project} piece={open.piece as ScreenPiece} onApproved={() => setChosen(null)} />
      )}
      <Card className="min-h-0 gap-0 pt-4">
        <CardHeader className="pb-3">
          <CardTitle>
            <h2>{talk.title}</h2>
          </CardTitle>
          <CardDescription>About this {kind} only. Pictures you like help a lot.</CardDescription>
        </CardHeader>
        <Chat
          key={`chat ${keyOf(open)}`}
          projectId={project.id}
          label={`Conversation about ${piece.title}`}
          chat={piece.chat}
          waiting={hasUnread(piece) && (piece.making ? talk.busy : talk.next)}
          empty={piece.status === 'waiting' ? talk.empty : 'Nothing said yet.'}
          to={talk.who}
          placeholder={piece.status === 'waiting' ? 'Describe how it should look' : 'Ask for a change'}
          onSend={(text, files) =>
            kind === 'model' ? sendAboutArt(project.id, piece.name, text, files) : sendAbout(project.id, 'screens', piece.name, text, files)
          }
        />
      </Card>
    </ProjectPage>
  );
}

const modelOf = (project: Project, { name }: ArtPiece) => project.build!.models?.find((model) => model.name === name);

type PieceProps = { project: Project; piece: ArtPiece };

type ButtonProps = { project: Project; open: Open; isOpen: boolean; onOpen: () => void };

function pictureOf(project: Project, { kind, piece }: Open) {
  if (kind === 'screen') return piece.madeAt ? screenLink(project.id, piece) : null;
  const model = modelOf(project, piece);
  return model ? modelLink(project.id, model) : null;
}

function PieceButton({ project, open, isOpen, onOpen }: ButtonProps) {
  const { kind, piece } = open;
  const picture = pictureOf(project, open);
  const Icon = kind === 'model' ? Brush : LayoutPanelTop;
  return (
    <button
      type="button"
      aria-current={isOpen}
      onClick={onOpen}
      className={cn(
        'flex w-48 cursor-pointer items-center gap-3 border bg-background p-2 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring lg:w-full',
        isOpen && 'border-primary ring-1 ring-primary',
      )}
    >
      {picture ? (
        <img src={picture} alt="" className="size-12 shrink-0 object-cover" />
      ) : (
        <span className="grid size-12 shrink-0 place-items-center bg-muted">
          <Icon className="size-5 text-muted-foreground" />
        </span>
      )}
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate text-sm font-medium first-letter:uppercase">{piece.title}</span>
        <Progress piece={piece} />
      </span>
    </button>
  );
}

const SIDES = {
  live: { label: 'Turn it around', Icon: Rotate3d },
  all: { label: 'All sides', Icon: Grid2x2 },
  compared: { label: 'Next to your picture', Icon: Columns2 },
};
type Side = keyof typeof SIDES;

/** `onApproved` moves on to the next model that needs a look. */
function Piece({ project, piece, onApproved }: PieceProps & { onApproved: () => void }) {
  const [chosen, setChosen] = useState<Side>('live');
  const { busy, error, run } = useAction();
  const model = modelOf(project, piece);
  const { pace } = project.workers.art;
  const approve = async () => {
    if (await run(() => approveArt(project.id, model!))) onApproved();
  };
  // Only a finished version has a comparison.
  const side = chosen === 'compared' && !model?.isCompared ? 'live' : chosen;
  const sides = (Object.keys(SIDES) as Side[]).filter((one) => one !== 'compared' || model?.isCompared);
  const link = model && modelLink(project.id, model, side === 'live' ? 'corner' : side);
  // Models without a stage of their own are shown like the others.
  const stage = model?.stage ?? project.build!.models?.find((other) => other.stage)?.stage;
  return (
    <Card className="min-h-0">
      <CardHeader>
        <CardTitle>
          <h2 className="first-letter:uppercase">{piece.title}</h2>
        </CardTitle>
        <CardDescription>{model?.description ?? piece.details}</CardDescription>
        {piece.status === 'approved' && (
          <CardAction>
            <Badge>
              <Check />
              Approved
            </Badge>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col gap-3">
        {model && side === 'live' && (
          <Suspense fallback={<div className="min-h-48 flex-1 border bg-muted" />}>
            <ModelViewer key={model.pictureAt} link={modelFileLink(project.id, model)} title={piece.title} stage={stage} picture={link!} />
          </Suspense>
        )}
        {link && side !== 'live' && (
          <a href={link} target="_blank" rel="noreferrer" title="Open the picture" className="grid min-h-0 flex-1 place-items-center border bg-muted">
            <img
              src={link}
              alt={`${piece.title}: ${SIDES[side].label.toLowerCase()}`}
              className="max-h-full min-h-0 w-full object-contain max-lg:aspect-square"
            />
          </a>
        )}
        {!link && (
          <div className={cn('grid min-h-48 flex-1 place-items-center border bg-muted', piece.making && 'animate-pulse motion-reduce:animate-none')}>
            <Brush className="size-10 text-clawd" />
          </div>
        )}
        {piece.making && (
          <p className="text-sm">
            The artist is {model ? 'working on this model' : 'making this model'}.{' '}
            {pace && (
              <span className="text-muted-foreground">
                <TimeLeft pace={pace} />.
              </span>
            )}
          </p>
        )}
        {piece.status === 'waiting' && !piece.making && (
          <p className="text-sm text-muted-foreground">
            The first model sets the style. The artist starts the others once you approve it.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {isReadyForYou(piece) && model && (
            <Button disabled={busy} onClick={approve}>
              <Check />
              Approve this model
            </Button>
          )}
          {model &&
            sides.map((one) => {
              const { label, Icon } = SIDES[one];
              return (
                <Button key={one} variant={one === side ? 'secondary' : 'ghost'} aria-pressed={one === side} onClick={() => setChosen(one)}>
                  <Icon />
                  {label}
                </Button>
              );
            })}
        </div>
        <ErrorText>{error}</ErrorText>
      </CardContent>
    </Card>
  );
}

/** One screen of the game, as the game will show it. */
function Screen({ project, piece, onApproved }: { project: Project; piece: ScreenPiece; onApproved: () => void }) {
  const { busy, error, run } = useAction();
  const { pace } = project.workers.design;
  const picture = piece.madeAt ? screenLink(project.id, piece) : null;
  const approve = async () => {
    if (await run(() => approveMade(project.id, 'screens', [piece]))) onApproved();
  };
  return (
    <Card className="min-h-0">
      <CardHeader>
        <CardTitle>
          <h2 className="first-letter:uppercase">{piece.title}</h2>
        </CardTitle>
        <CardDescription>{piece.details}</CardDescription>
        {piece.status === 'approved' && (
          <CardAction>
            <Badge>
              <Check />
              Approved
            </Badge>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col gap-3">
        {picture ? (
          <a href={picture} target="_blank" rel="noreferrer" title="Open the picture" className="grid min-h-0 flex-1 place-items-center border bg-muted">
            <img src={picture} alt={`The screen: ${piece.title}`} className="max-h-full min-h-0 w-full object-contain" />
          </a>
        ) : (
          <div className={cn('grid min-h-48 flex-1 place-items-center border bg-muted', piece.making && 'animate-pulse motion-reduce:animate-none')}>
            <LayoutPanelTop className="size-10 text-clawd" />
          </div>
        )}
        {piece.making && (
          <p className="text-sm">
            The UI Designer is working on the screens.{' '}
            {pace && (
              <span className="text-muted-foreground">
                <TimeLeft pace={pace} />.
              </span>
            )}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {isReadyForYou(piece) && (
            <Button disabled={busy} onClick={approve}>
              <Check />
              Approve this screen
            </Button>
          )}
          {picture && !piece.making && (
            <Button
              variant="outline"
              title="Opens in a new tab, with working buttons. The first time can take a minute."
              render={<a href={liveScreenLink(project.id, piece)} target="_blank" rel="noreferrer" />}
              nativeButton={false}
            >
              <ExternalLink />
              Try it
            </Button>
          )}
        </div>
        <ErrorText>{error}</ErrorText>
      </CardContent>
    </Card>
  );
}

function LeaveToTeam({ project }: { project: Project }) {
  const { busy, error, run } = useAction();
  return (
    <>
      <ErrorText>{error}</ErrorText>
      <Button
        variant="outline"
        disabled={busy}
        title="Approves what is ready, and lets the artist finish the rest alone"
        onClick={() => run(() => leaveArtToTeam(project.id))}
      >
        <FastForward />
        Let the team finish the art
      </Button>
    </>
  );
}
