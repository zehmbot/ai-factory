import { Brush, Check, Clock, FastForward, Eye, LoaderCircle, MessageSquare, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { hasUnread, stageOf, type ArtPiece, type Project } from '../../server/project.ts';
import { approveArt, leaveArtToTeam, modelLink, sendAboutArt, viewsLink } from './api';
import { Chat } from './Chat';
import { ErrorText } from './ErrorText';
import { ProjectPage } from './ProjectPage';
import { TimeLeft } from './TimeLeft';
import { useAction } from './useAction';

type Look = { label: string; Icon: LucideIcon; className?: string };

function lookOf(piece: ArtPiece): Look {
  if (piece.making) return { label: 'Working on it', Icon: LoaderCircle, className: '[&>svg]:animate-spin motion-reduce:[&>svg]:animate-none' };
  if (hasUnread(piece)) return { label: 'Reads your message next', Icon: MessageSquare };
  if (piece.status === 'approved') return { label: 'Approved', Icon: Check };
  if (piece.status === 'ready') return { label: 'Needs you', Icon: Eye, className: 'text-clawd font-medium' };
  return { label: 'Not started', Icon: Clock };
}

const isReadyForYou = (piece: ArtPiece) => piece.status === 'ready' && !piece.making && !hasUnread(piece);

/** Where the user and the artist agree on each model before the game is built around it. */
export function ArtRoom({ project }: { project: Project }) {
  const art = project.build!.art!;
  const [chosen, setChosen] = useState<string | null>(null);
  const piece = art.find(({ name }) => name === chosen) ?? art.find(isReadyForYou) ?? art.find(({ making }) => making) ?? art[0]!;
  return (
    <ProjectPage
      project={project}
      action={stageOf(project) === 'art' && !project.build!.artAlone && <LeaveToTeam project={project} />}
      className="grid auto-rows-max grid-cols-1 gap-4 bg-muted/50 lg:grid-cols-[13rem_1.25fr_1fr] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden"
    >
      <nav aria-label="Models" className="min-h-0 lg:overflow-y-auto">
        <ul className="flex gap-2 overflow-x-auto lg:flex-col">
          {art.map((one) => (
            <li key={one.name} className="shrink-0">
              <PieceButton project={project} piece={one} isOpen={one === piece} onOpen={() => setChosen(one.name)} />
            </li>
          ))}
        </ul>
      </nav>
      {/* The keys start a new conversation and picture for each model. */}
      <Piece key={`piece ${piece.name}`} project={project} piece={piece} onApproved={() => setChosen(null)} />
      <Card className="min-h-0 gap-0 pt-4">
        <CardHeader className="pb-3">
          <CardTitle>
            <h2>Technical Artist</h2>
          </CardTitle>
          <CardDescription>About this model only. Pictures you like help a lot.</CardDescription>
        </CardHeader>
        <Chat
          key={`chat ${piece.name}`}
          projectId={project.id}
          label={`Conversation about ${piece.title}`}
          chat={piece.chat}
          waiting={hasUnread(piece) && (piece.making ? 'The artist is working on it…' : 'The artist reads this next.')}
          empty={
            piece.status === 'waiting'
              ? 'Tell the artist how you want it, or add reference pictures. They read it before they start.'
              : 'Nothing said yet.'
          }
          to="the artist"
          placeholder={piece.status === 'waiting' ? 'Describe how it should look' : 'Ask for a change'}
          onSend={(text, files) => sendAboutArt(project.id, piece.name, text, files)}
        />
      </Card>
    </ProjectPage>
  );
}

const modelOf = (project: Project, { name }: ArtPiece) => project.build!.models?.find((model) => model.name === name);

type PieceProps = { project: Project; piece: ArtPiece };

function PieceButton({ project, piece, isOpen, onOpen }: PieceProps & { isOpen: boolean; onOpen: () => void }) {
  const model = modelOf(project, piece);
  const { label, Icon, className } = lookOf(piece);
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
      {model ? (
        <img src={modelLink(project.id, model)} alt="" className="size-12 shrink-0 object-cover" />
      ) : (
        <span className="grid size-12 shrink-0 place-items-center bg-muted">
          <Brush className="size-5 text-muted-foreground" />
        </span>
      )}
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate text-sm font-medium first-letter:uppercase">{piece.title}</span>
        <span className={cn('flex items-center gap-1 text-xs text-muted-foreground [&>svg]:size-3 [&>svg]:shrink-0', className)}>
          <Icon />
          {label}
        </span>
      </span>
    </button>
  );
}

/** `onApproved` moves on to the next model that needs a look. */
function Piece({ project, piece, onApproved }: PieceProps & { onApproved: () => void }) {
  const [allSides, setAllSides] = useState(false);
  const { busy, error, run } = useAction();
  const model = modelOf(project, piece);
  const { pace } = project.workers.art;
  const approve = async () => {
    if (await run(() => approveArt(project.id, model!))) onApproved();
  };
  const link = model && (allSides ? viewsLink(project.id, model) : modelLink(project.id, model));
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
        {link ? (
          <a href={link} target="_blank" rel="noreferrer" title="Open the picture" className="grid min-h-0 flex-1 place-items-center border bg-muted">
            <img
              src={link}
              alt={allSides ? `${piece.title} from four sides, next to a person` : piece.title}
              className="max-h-full min-h-0 w-full object-contain max-lg:aspect-square"
            />
          </a>
        ) : (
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
          {model && (
            <Button variant="outline" onClick={() => setAllSides(!allSides)}>
              <Eye />
              {allSides ? 'Show it up close' : 'Show all sides'}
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
