import { Cloud, FolderOpen, RotateCcw, Save } from 'lucide-react';
import { useState } from 'react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldContent, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Switch } from '@/components/ui/switch';
import { RECOMMENDED_EFFORT, type Effort, type RoleId } from '../../server/crews.ts';
import { MOST_WORKERS, type Settings } from '../../server/project.ts';
import { chooseFolder, saveSettings } from './api';
import { NAMES } from './crew';
import { ErrorText } from './ErrorText';
import { Page } from './Page';
import { useAction } from './useAction';

const EFFORTS: Record<Effort, string> = { low: 'Low', medium: 'Medium', high: 'High' };
const WORKERS = Object.keys(NAMES) as RoleId[];
const COUNTS = Array.from({ length: MOST_WORKERS }, (_, i) => i + 1);
const FORM = 'settings';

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
    <Page
      title="Settings"
      description="Changes apply as soon as you save them."
      className="bg-muted/50"
      actions={
        <>
          <output className="text-sm text-muted-foreground">{justSaved && unchanged && 'Saved.'}</output>
          <Button type="submit" form={FORM} disabled={unchanged || saving.busy}>
            <Save />
            {saving.busy ? 'Saving…' : 'Save'}
          </Button>
        </>
      }
    >
      <form
        id={FORM}
        className="mx-auto flex max-w-2xl flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <ErrorText>{saving.error}</ErrorText>
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Projects folder</h2>
            </CardTitle>
            <CardDescription id="folder-help">
              New projects are saved here. Projects you already have stay where they are.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-2">
              <Input
                aria-label="Projects folder"
                aria-describedby="folder-help"
                className="flex-1 basis-60"
                value={draft.workspace}
                spellCheck={false}
                onChange={(e) => change({ workspace: e.target.value })}
              />
              {canChooseFolder && (
                <Button variant="outline" disabled={choosing.busy} onClick={choose}>
                  <FolderOpen />
                  {choosing.busy ? 'Choosing…' : 'Choose folder'}
                </Button>
              )}
            </div>
            <ErrorText>{choosing.error}</ErrorText>
            {isInOneDrive(draft.workspace) && (
              <Alert>
                <Cloud />
                <AlertTitle>This folder is in OneDrive</AlertTitle>
                <AlertDescription>
                  OneDrive copies everything in it to the internet. That can slow down building, so a folder outside
                  OneDrive works better.
                </AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Workers</h2>
            </CardTitle>
            <CardDescription>How your crew uses your Claude plan.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Field>
              <FieldLabel htmlFor="count">How many work at the same time</FieldLabel>
              <NativeSelect
                id="count"
                className="w-full"
                value={draft.workersAtOnce}
                onChange={(e) => change({ workersAtOnce: Number(e.target.value) })}
              >
                {COUNTS.map((count) => (
                  <NativeSelectOption key={count} value={count}>
                    {count}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <FieldDescription>More is faster, but uses up your Claude plan sooner.</FieldDescription>
            </Field>
            <Field orientation="horizontal">
              <FieldContent>
                <FieldLabel htmlFor="samples">Make a sample picture for every game</FieldLabel>
                <FieldDescription>
                  You see the art style before the game is built. When this is off, you can still ask for one.
                </FieldDescription>
              </FieldContent>
              <Switch
                id="samples"
                checked={draft.samples}
                onCheckedChange={(samples) => change({ samples })}
              />
            </Field>
            <Accordion>
              <AccordionItem>
                <AccordionTrigger>How hard each worker thinks</AccordionTrigger>
                <AccordionContent className="flex flex-col items-start gap-4 p-1">
                  <p className="text-muted-foreground">High gives better answers and uses more of your plan.</p>
                  <div className="grid w-full gap-x-4 gap-y-3 sm:grid-cols-2 md:grid-cols-3">
                    {WORKERS.map((id) => (
                      <EffortField
                        key={id}
                        id={id}
                        value={draft.effort[id]}
                        onChange={(effort) => change({ effort: { ...draft.effort, [id]: effort } })}
                      />
                    ))}
                  </div>
                  {WORKERS.some((id) => draft.effort[id] !== RECOMMENDED_EFFORT[id]) && (
                    <Button variant="outline" onClick={() => change({ effort: RECOMMENDED_EFFORT })}>
                      <RotateCcw />
                      Use what we recommend
                    </Button>
                  )}
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </CardContent>
        </Card>
      </form>
    </Page>
  );
}

type EffortFieldProps = { id: RoleId; value: Effort; onChange: (effort: Effort) => void };

const EffortField = ({ id, value, onChange }: EffortFieldProps) => (
  <Field>
    <FieldLabel htmlFor={`effort-${id}`}>{NAMES[id]}</FieldLabel>
    <NativeSelect
      id={`effort-${id}`}
      className="w-full"
      value={value}
      onChange={(e) => onChange(e.target.value as Effort)}
    >
      {Object.entries(EFFORTS).map(([effort, label]) => (
        <NativeSelectOption key={effort} value={effort}>
          {label}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  </Field>
);
