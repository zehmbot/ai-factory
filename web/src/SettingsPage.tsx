import { FolderOpen, RotateCcw, Save } from 'lucide-react';
import { useState } from 'react';
import { RECOMMENDED_EFFORT, type Effort, type RoleId } from '../../server/crews.ts';
import { MOST_WORKERS, type Settings } from '../../server/project.ts';
import { chooseFolder, saveSettings } from './api';
import { NAMES } from './crew';
import { useAction } from './useAction';

const EFFORTS: Record<Effort, string> = { low: 'Low', medium: 'Medium', high: 'High' };
const WORKERS = Object.keys(NAMES) as RoleId[];
const COUNTS = Array.from({ length: MOST_WORKERS }, (_, i) => i + 1);

const isInOneDrive = (path: string) => /[\\/]OneDrive/i.test(path);

export function SettingsPage({ saved, canChooseFolder }: { saved: Settings; canChooseFolder: boolean }) {
  const [changes, setChanges] = useState<Partial<Settings>>({});
  const [justSaved, setJustSaved] = useState(false);
  const saving = useAction();
  const choosing = useAction();
  const draft = { ...saved, ...changes };
  const unchanged = JSON.stringify(draft) === JSON.stringify(saved);

  function change(part: Partial<Settings>) {
    setChanges({ ...changes, ...part });
    setJustSaved(false);
  }

  async function save() {
    const worked = await saving.run(() => saveSettings(draft));
    if (worked) setChanges({});
    setJustSaved(worked);
  }

  const choose = () =>
    choosing.run(async () => {
      const folder = await chooseFolder();
      if (folder) change({ workspace: folder });
    });

  return (
    <form
      className="settings"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <h1>Settings</h1>

      <fieldset className="panel">
        <legend>Projects folder</legend>
        <div className="folder">
          <input
            aria-label="Projects folder"
            aria-describedby="folder-help"
            value={draft.workspace}
            spellCheck={false}
            onChange={(e) => change({ workspace: e.target.value })}
          />
          {canChooseFolder && (
            <button type="button" className="second" disabled={choosing.busy} onClick={choose}>
              <FolderOpen />
              {choosing.busy ? 'Choosing…' : 'Choose folder'}
            </button>
          )}
        </div>
        <p id="folder-help">New projects are saved here. Projects you already have stay where they are.</p>
        {isInOneDrive(draft.workspace) && (
          <p className="notice">
            OneDrive copies everything in this folder to the internet. That can slow down building, so a folder
            outside OneDrive works better.
          </p>
        )}
        {choosing.error && <p className="notice" role="alert">{choosing.error}</p>}
      </fieldset>

      <fieldset className="panel">
        <legend>Workers</legend>
        <label className="field">
          How many work at the same time
          <select
            value={draft.workersAtOnce}
            onChange={(e) => change({ workersAtOnce: Number(e.target.value) })}
          >
            {COUNTS.map((count) => (
              <option key={count} value={count}>
                {count}
              </option>
            ))}
          </select>
          <small>More is faster, but uses up your Claude plan sooner.</small>
        </label>
        <details>
          <summary>How hard each worker thinks</summary>
          <p>High gives better answers and uses more of your plan.</p>
          <div className="efforts">
            {WORKERS.map((id) => (
              <label key={id} className="field">
                {NAMES[id]}
                <select
                  value={draft.effort[id]}
                  onChange={(e) => change({ effort: { ...draft.effort, [id]: e.target.value as Effort } })}
                >
                  {Object.entries(EFFORTS).map(([effort, label]) => (
                    <option key={effort} value={effort}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          {WORKERS.some((id) => draft.effort[id] !== RECOMMENDED_EFFORT[id]) && (
            <button type="button" className="second" onClick={() => change({ effort: RECOMMENDED_EFFORT })}>
              <RotateCcw />
              Use what we recommend
            </button>
          )}
        </details>
      </fieldset>

      {saving.error && <p className="notice" role="alert">{saving.error}</p>}
      <div className="actions">
        <button type="submit" disabled={unchanged || saving.busy}>
          <Save />
          {saving.busy ? 'Saving…' : 'Save'}
        </button>
        <output>{justSaved && unchanged && 'Saved.'}</output>
      </div>
    </form>
  );
}
