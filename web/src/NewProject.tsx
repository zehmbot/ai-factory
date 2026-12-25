import { useState } from 'react';
import type { RepoChoice } from '../../server/project.ts';
import { createProject } from './api';
import { drawClawd } from './art/clawd';
import { PixelCanvas } from './art/PixelCanvas';
import { FLOOR, PALE, WHITE } from './art/pixels';
import { WORKERS } from './crew';
import { NO_REPO, RepoField } from './RepoField';
import { officeOf } from './route';
import { useAction } from './useAction';

const SPACE_PER_WORKER = 20;

export function NewProject() {
  const [idea, setIdea] = useState('');
  const [repo, setRepo] = useState<RepoChoice>(NO_REPO);
  const { busy, error, run } = useAction();

  const start = () =>
    run(async () => {
      location.hash = officeOf(await createProject(idea, repo.url ? repo : undefined));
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
            r(0, 0, w, 24, PALE);
            r(0, 23, w, 1, WHITE);
            r(0, 24, w, 6, FLOOR);
            const left = (w - WORKERS.length * SPACE_PER_WORKER) / 2 + 2;
            WORKERS.forEach((who, i) =>
              drawClawd(r, who, left + i * SPACE_PER_WORKER, 16, { t: t + i * 9, bob: (t + i * 3) % 16 < 8 }),
            );
          }}
        />
      </div>
      <h1>
        <label htmlFor="idea">What web app should we build?</label>
      </h1>
      <textarea
        id="idea"
        rows={4}
        maxLength={5000}
        required
        value={idea}
        onChange={(e) => setIdea(e.target.value)}
        placeholder="A booking page for my barber shop that reminds customers the day before"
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
      </button>
    </form>
  );
}
