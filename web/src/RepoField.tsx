import { useEffect, useState } from 'react';
import { accountFor, type RepoChoice } from '../../server/project.ts';
import { githubAccounts } from './api';

type Props = { value: RepoChoice; onChange: (value: RepoChoice) => void };

export const NO_REPO: RepoChoice = { url: '', account: null };

export function RepoField({ value, onChange }: Props) {
  const [accounts, setAccounts] = useState<string[]>([]);
  useEffect(() => {
    githubAccounts().then(setAccounts, () => setAccounts([]));
  }, []);

  return (
    <div className="field-group">
      <label className="field">
        Link to an empty repository
        <input
          type="url"
          value={value.url}
          onChange={(e) => onChange({ ...value, url: e.target.value })}
          placeholder="https://github.com/you/your-project"
          aria-describedby="repo-help"
        />
        <small id="repo-help">Nothing is sent there until you approve the finished app.</small>
      </label>
      {value.url && accounts.length > 1 && (
        <label className="field">
          GitHub account
          <select
            value={accountFor(value, accounts) ?? ''}
            onChange={(e) => onChange({ ...value, account: e.target.value })}
          >
            {accounts.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
