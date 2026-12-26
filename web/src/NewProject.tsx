import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { CREWS, type Kind } from '../../server/crews.ts';
import type { RepoChoice } from '../../server/project.ts';
import { createProject } from './api';
import { drawClawd } from './art/clawd';
import { PixelCanvas } from './art/PixelCanvas';
import { FLOOR, WALL, WHITE } from './art/pixels';
import { NO_REPO, RepoField } from './RepoField';
import { officeOf } from './route';
import { KIND_ICONS } from './Sidebar';
import { useAction } from './useAction';

const SPACE_PER_WORKER = 18;

const KINDS: { kind: Kind; label: string; example: string }[] = [
  {
    kind: 'web',
    label: 'Web app',
    example: 'A booking page for my barber shop that reminds customers the day before',
  },
  {
    kind: 'game',
    label: 'Game',
    example: 'A cave runner where your lantern slowly goes out',
  },
];

export function NewProject() {
  const [kind, setKind] = useState<Kind>('web');
  const [idea, setIdea] = useState('');
  const [repo, setRepo] = useState<RepoChoice>(NO_REPO);
  const { busy, error, run } = useAction();

  const { roles } = CREWS[kind];

  const start = () =>
    run(async () => {
      location.hash = officeOf(await createProject(kind, idea, repo.url ? repo : undefined));
    });

  return (
    <form
      className="new-project"
      onSubmit={(e) => {
        e.preventDefault();
        void start();
      }}
    >
      <div className="frame">
        <PixelCanvas
          scale={(width) => (width > 640 ? 4 : 2)}
          height={30}
          label="Your crew, lined up and ready"
          draw={(r, w, t) => {
            r(0, 0, w, 24, WALL);
            r(0, 23, w, 1, WHITE);
            r(0, 24, w, 6, FLOOR);
            const left = (w - roles.length * SPACE_PER_WORKER) / 2 + 1;
            roles.forEach((who, i) =>
              drawClawd(r, who, left + i * SPACE_PER_WORKER, 16, { t: t + i * 9, bob: (t + i * 3) % 16 < 8 }),
            );
          }}
        />
      </div>
      <h1>
        <label htmlFor="idea">What should we build?</label>
      </h1>
      <fieldset className="kinds">
        <legend className="unseen">Kind of project</legend>
        {KINDS.map((option) => {
          const Icon = KIND_ICONS[option.kind];
          return (
            <label key={option.kind}>
              <input
                type="radio"
                name="kind"
                checked={option.kind === kind}
                onChange={() => setKind(option.kind)}
              />
              <Icon />
              {option.label}
            </label>
          );
        })}
      </fieldset>
      <textarea
        id="idea"
        rows={4}
        maxLength={5000}
        required
        value={idea}
        onChange={(e) => setIdea(e.target.value)}
        placeholder={KINDS.find((option) => option.kind === kind)!.example}
        aria-describedby="idea-help"
      />
      <p id="idea-help">A sentence or two is enough. The team shows you a spec before anything gets built.</p>
      <details>
        <summary>Add a GitHub repository (optional)</summary>
        <RepoField value={repo} onChange={setRepo} />
      </details>
      {error && <p className="notice" role="alert">{error}</p>}
      <button type="submit" disabled={busy || !idea.trim()}>
        {busy ? 'Starting…' : 'Start'}
        <ArrowRight />
      </button>
    </form>
  );
}
