import { Brush } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { hasUnread, stageOf, type Project, type Style } from '../../server/project.ts';
import { sendMessage } from './api';
import { ErrorText } from './ErrorText';
import { chooseFiles } from './files';
import { SamplePicture } from './SamplePicture';
import { StylePicker } from './StylePicker';
import { useAction } from './useAction';

const PROMISES: Record<Style['fit'], string> = {
  strong: 'We can do this well',
  partly: 'We can do part of this',
  weak: 'We can’t do this well',
};

/** The art style, how well the crew can make it, and a way to change it before the build starts. */
export function StyleCard({ project, style }: { project: Project; style: Style }) {
  const { busy, error, run } = useAction();
  const [changing, setChanging] = useState(false);
  const [other, setOther] = useState('');
  const { wanted, chosenBy, fit, why, closest } = style;
  const isStrong = fit === 'strong';
  const waiting = busy || hasUnread(project);

  const ask = (text: string) =>
    run(async () => {
      await sendMessage(project.id, text);
      setChanging(false);
    });

  return (
    <section aria-label="Art style" className="flex flex-col gap-3 border bg-muted/50 p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Brush className="size-4 shrink-0 text-clawd" />
        <h3 className="flex-1 basis-48 font-medium first-letter:uppercase">{wanted}</h3>
        <Badge variant={isStrong ? 'outline' : 'default'}>
          {isStrong && chosenBy === 'team' ? 'Our choice' : PROMISES[fit]}
        </Badge>
      </div>
      <SamplePicture project={project} />
      <p className="leading-relaxed">{why}</p>
      {!isStrong && closest && (
        <p className="leading-relaxed">
          <span className="font-medium">The closest we do well:</span> {closest}
        </p>
      )}
      {stageOf(project) === 'meeting' && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {!isStrong && closest && (
              <Button disabled={waiting} onClick={() => ask(`Let’s use the closest style instead: ${closest}`)}>
                Use the closest style
              </Button>
            )}
            {!isStrong && (
              <Button variant="outline" onClick={chooseFiles}>
                Give the team files
              </Button>
            )}
            <Button
              variant="outline"
              disabled={waiting}
              aria-expanded={changing}
              onClick={() => {
                setChanging(!changing);
                setOther('');
              }}
            >
              {changing ? 'Keep this style' : 'Change the style'}
            </Button>
          </div>
          {changing && (
            <>
              <StylePicker onChange={setOther} />
              <Button
                className="self-start"
                disabled={waiting || !other}
                onClick={() => ask(`Let’s use this art style instead: ${other}`)}
              >
                Use this style
              </Button>
            </>
          )}
          <ErrorText>{error}</ErrorText>
        </>
      )}
    </section>
  );
}
