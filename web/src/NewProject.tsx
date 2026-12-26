import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter } from '@/components/ui/card';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { CREWS, type Kind } from '../../server/crews.ts';
import type { RepoChoice } from '../../server/project.ts';
import { createProject } from './api';
import { KIND_ICONS } from './AppSidebar';
import { drawClawd } from './art/clawd';
import { PixelCanvas } from './art/PixelCanvas';
import { FLOOR, NIGHT, NIGHT_WALL, WALL, WHITE } from './art/pixels';
import { ErrorText } from './ErrorText';
import { Page } from './Page';
import { NO_REPO, RepoField } from './RepoField';
import { officeOf } from './route';
import { isDark } from './theme';
import { StylePicker } from './StylePicker';
import { useAction } from './useAction';

const SPACE_PER_WORKER = 18;

const USUAL_STYLES: Record<Kind, string> = {
  web: 'The team usually goes for clean and modern, in colours that suit your idea.',
  game: 'The team usually goes for clean low-poly in 3D, or bold cartoon shapes in 2D.',
};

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
  const [style, setStyle] = useState('');
  const [repo, setRepo] = useState<RepoChoice>(NO_REPO);
  const { busy, error, run } = useAction();

  const pickKind = (chosen: Kind) => {
    setKind(chosen);
    setStyle('');
  };

  const start = () =>
    run(async () => {
      location.hash = officeOf(await createProject(kind, idea, style, repo.url ? repo : undefined));
    });

  return (
    <Page title="New project" description="Your crew is ready." className="bg-muted/50">
      <form
        className="mx-auto max-w-3xl"
        onSubmit={(e) => {
          e.preventDefault();
          void start();
        }}
      >
        <Card className="pt-0">
          <Crew kind={kind} />
          <CardContent>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="idea" className="text-lg font-semibold">
                  What should we build?
                </FieldLabel>
                <ToggleGroup
                  aria-label="Kind of project"
                  variant="outline"
                  spacing={2}
                  value={[kind]}
                  onValueChange={([chosen]) => chosen && pickKind(chosen as Kind)}
                >
                  {KINDS.map((option) => {
                    const Icon = KIND_ICONS[option.kind];
                    return (
                      <ToggleGroupItem
                        key={option.kind}
                        value={option.kind}
                        className="aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background"
                      >
                        <Icon />
                        {option.label}
                      </ToggleGroupItem>
                    );
                  })}
                </ToggleGroup>
                <Textarea
                  id="idea"
                  className="min-h-20"
                  maxLength={5000}
                  required
                  value={idea}
                  onChange={(e) => setIdea(e.target.value)}
                  placeholder={KINDS.find((option) => option.kind === kind)!.example}
                  aria-describedby="idea-help"
                />
                <FieldDescription id="idea-help">
                  A sentence or two is enough. The team shows you a spec before anything gets built.
                </FieldDescription>
              </Field>
              <Field>
                <FieldLabel>Which art style do you want?</FieldLabel>
                {/* The key starts over when the other kind has other styles. */}
                <StylePicker key={kind} kind={kind} withTeam onChange={setStyle} />
                <FieldDescription>
                  {style ? 'The team tells you how well it can do this before anything gets built.' : USUAL_STYLES[kind]}
                </FieldDescription>
              </Field>
              <Accordion>
                <AccordionItem>
                  <AccordionTrigger>Add a GitHub repository (optional)</AccordionTrigger>
                  <AccordionContent className="p-1">
                    <RepoField value={repo} onChange={setRepo} />
                  </AccordionContent>
                </AccordionItem>
              </Accordion>
            </FieldGroup>
          </CardContent>
          <CardFooter className="justify-between gap-3">
            <ErrorText>{error}</ErrorText>
            <Button type="submit" className="ml-auto" disabled={busy || !idea.trim()}>
              {busy ? 'Starting…' : 'Start'}
              <ArrowRight />
            </Button>
          </CardFooter>
        </Card>
      </form>
    </Page>
  );
}

function Crew({ kind }: { kind: Kind }) {
  const { roles } = CREWS[kind];
  return (
    <PixelCanvas
      scale={(width) => (width > 640 ? 4 : 2)}
      height={30}
      label="Your crew, lined up and ready"
      draw={(r, w, t) => {
        r(0, 0, w, 24, isDark() ? NIGHT_WALL : WALL);
        r(0, 23, w, 1, isDark() ? NIGHT : WHITE);
        r(0, 24, w, 6, FLOOR);
        const left = (w - roles.length * SPACE_PER_WORKER) / 2 + 1;
        roles.forEach((who, i) =>
          drawClawd(r, who, left + i * SPACE_PER_WORKER, 16, { t: t + i * 9, bob: (t + i * 3) % 16 < 8 }),
        );
      }}
    />
  );
}
