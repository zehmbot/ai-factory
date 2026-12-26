import { ExternalLink, FolderOpen, Link, Play, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { stageOf, type Build, type Model, type Project, type RepoChoice } from '../../server/project.ts';
import { appLink, connectRepo, modelLink, pictureLink, playWindowsGame, showWindowsGame } from './api';
import { THINGS } from './crew';
import { ErrorText } from './ErrorText';
import type { Part } from './Parts';
import { NO_REPO, RepoField } from './RepoField';
import { specParts } from './spec-parts';
import { useAction } from './useAction';

/** The app itself once it runs, and how far the work is until then. */
export function appParts(project: Project): Part[] {
  const { kind, build } = project;
  const [overview, ...details] = specParts(project);
  const thing = kind === 'game' ? 'Game' : 'App';
  return [
    ...(isReady(project) ? [{ name: thing, content: <Finished project={project} /> }] : []),
    ...(build?.models?.length ? [{ name: 'Models', content: <Models id={project.id} models={build.models} /> }] : []),
    { name: 'Work', content: build ? <Work build={build} /> : <p>The CTO is splitting up the work.</p> },
    ...(isReady(project) ? [{ name: 'GitHub', content: <GitHub project={project} /> }] : []),
    { name: 'Spec', content: overview!.content },
    ...details.filter(({ name }) => name === 'How it plays' || name === 'Stack'),
  ];
}

export const isReady = (project: Project) => ['demo', 'done'].includes(stageOf(project));

function Finished({ project: { id, kind, build, folder } }: { project: Project }) {
  const { issues, pictureAt, windowsGame } = build!;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {windowsGame ? <WindowsGame id={id} /> : <InBrowser id={id} kind={kind} />}
      </div>
      {issues.length > 0 && <Unfixed issues={issues} />}
      {/* The picture takes whatever height the rest leaves. */}
      {pictureAt && (
        <img
          src={pictureLink(id, pictureAt)}
          alt={`The finished ${THINGS[kind]}`}
          className="max-h-160 min-h-36 w-full flex-[1_1_9rem] border object-cover object-top max-lg:flex-none"
        />
      )}
      <p className="text-xs wrap-anywhere text-muted-foreground">Saved in {folder}</p>
    </>
  );
}

const Unfixed = ({ issues }: Pick<Build, 'issues'>) => (
  <Alert variant="destructive">
    <TriangleAlert />
    <AlertTitle>The team couldn’t fix everything</AlertTitle>
    <AlertDescription>
      <p>Approve it like this, or ask them to try again.</p>
      <ul className="list-inside list-disc">
        {issues.map(({ title }) => (
          <li key={title}>{title}</li>
        ))}
      </ul>
    </AlertDescription>
  </Alert>
);

const Models = ({ id, models }: { id: string; models: Model[] }) => (
  <ul className="grid grid-cols-2 gap-4 xl:grid-cols-3">
    {models.map((model) => (
      <li key={model.name} className="flex flex-col border">
        <a href={modelLink(id, model)} target="_blank" rel="noreferrer" title="Open the picture">
          <img src={modelLink(id, model)} alt="" className="aspect-square w-full object-cover" />
        </a>
        <div className="flex flex-col gap-1 border-t p-3">
          <h3 className="font-medium first-letter:uppercase">{model.name.replaceAll(/[-_]/g, ' ')}</h3>
          <p className="text-xs text-muted-foreground">{model.description}</p>
        </div>
      </li>
    ))}
  </ul>
);

function InBrowser({ id, kind }: Pick<Project, 'id' | 'kind'>) {
  const isGame = kind === 'game';
  return (
    <Button
      variant="outline"
      title="Opens in a new tab. The first time can take a minute."
      render={<a href={appLink(id)} target="_blank" rel="noreferrer" />}
      nativeButton={false}
    >
      {isGame ? <Play /> : <ExternalLink />}
      {isGame ? 'Play in the browser' : 'Open the app'}
    </Button>
  );
}

/** Browser builds of these games are only for the Test Engineer. */
function WindowsGame({ id }: { id: string }) {
  const { busy, error, run } = useAction();
  return (
    <>
      <Button
        variant="outline"
        title="Runs directly on your PC, not in Docker."
        disabled={busy}
        onClick={() => run(() => playWindowsGame(id))}
      >
        <Play />
        {busy ? 'Opening…' : 'Play the game'}
      </Button>
      <Button variant="ghost" disabled={busy} onClick={() => run(() => showWindowsGame(id))}>
        <FolderOpen />
        Show in folder
      </Button>
      <ErrorText>{error}</ErrorText>
    </>
  );
}

function Work({ build: { tasks } }: { build: Build }) {
  const now = tasks.find((task) => !task.done);
  const stateOf = (task: (typeof tasks)[number]) => {
    if (task.done) return 'Done';
    return task === now ? 'Now' : 'Next';
  };
  return (
    <ol className="divide-y">
      {tasks.map((task, i) => (
        // oxlint-disable-next-line react/no-array-index-key -- tasks are only added at the end
        <li key={i} className={cn('flex items-center gap-4 py-2.5', task.done && 'text-muted-foreground')}>
          <span className="flex-1 first-letter:uppercase">
            {task.kind === 'fix' ? `Fix: ${task.title}` : task.title}
          </span>
          <Badge variant={task === now ? 'default' : 'outline'}>{stateOf(task)}</Badge>
        </li>
      ))}
    </ol>
  );
}

function GitHub({ project: { id, repo } }: { project: Project }) {
  const [choice, setChoice] = useState<RepoChoice>(NO_REPO);
  const { busy, error, run } = useAction();
  if (repo) {
    return (
      <p>
        {repo.pushed ? 'Saved on GitHub at ' : 'Goes to GitHub when you approve it: '}
        <a href={repo.url} target="_blank" rel="noreferrer" className="font-medium text-primary underline underline-offset-4">
          {repo.url.replace('https://github.com/', '')}
        </a>
      </p>
    );
  }
  return (
    <form
      className="flex max-w-lg flex-col items-start gap-4 p-1"
      onSubmit={(e) => {
        e.preventDefault();
        void run(() => connectRepo(id, choice));
      }}
    >
      <RepoField value={choice} onChange={setChoice} />
      <ErrorText>{error}</ErrorText>
      <Button type="submit" variant="outline" disabled={busy || !choice.url}>
        <Link />
        {busy ? 'Checking…' : 'Use this repository'}
      </Button>
    </form>
  );
}
