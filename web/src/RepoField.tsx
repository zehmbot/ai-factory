import { useEffect, useState } from 'react';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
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
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor="repo">Link to an empty repository</FieldLabel>
        <Input
          id="repo"
          type="url"
          value={value.url}
          onChange={(e) => onChange({ ...value, url: e.target.value })}
          placeholder="https://github.com/you/your-project"
          aria-describedby="repo-help"
        />
        <FieldDescription id="repo-help">
          Nothing is sent there until you approve the finished app.
        </FieldDescription>
      </Field>
      {value.url && accounts.length > 1 && (
        <Field>
          <FieldLabel htmlFor="account">GitHub account</FieldLabel>
          <NativeSelect
            id="account"
            className="w-full"
            value={accountFor(value, accounts) ?? ''}
            onChange={(e) => onChange({ ...value, account: e.target.value })}
          >
            {accounts.map((name) => (
              <NativeSelectOption key={name}>{name}</NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
      )}
    </FieldGroup>
  );
}
