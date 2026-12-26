import { Sparkles, WandSparkles } from 'lucide-react';
import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import type { Kind } from '../../server/crews.ts';

type Choice = { name: string; picture?: string; only?: Kind };

const TEAM = 'Team’s choice';
const OWN = 'Something else';
const STYLES: Choice[] = [
  { name: 'Low-poly 3D', picture: 'low-poly.jpg', only: 'game' },
  { name: 'Cartoon', picture: 'cartoon.svg' },
  { name: 'Pixel art', picture: 'pixel.png' },
  { name: 'Neon', picture: 'neon.svg' },
  { name: 'Minimal', picture: 'minimal.svg' },
];

type Props = {
  kind: Kind;
  /** Leaves the choice to the team when true. */
  withTeam?: boolean;
  /** Receives the style in words, or nothing when the user left it open. */
  onChange: (style: string) => void;
};

export function StylePicker({ kind, withTeam = false, onChange }: Props) {
  const [chosen, setChosen] = useState(withTeam ? TEAM : '');
  const styles = STYLES.filter(({ only }) => !only || only === kind);
  const choices = [...(withTeam ? [{ name: TEAM }] : []), ...styles, { name: OWN }];

  const choose = (name: string) => {
    setChosen(name);
    onChange(name === TEAM || name === OWN ? '' : name);
  };

  return (
    <div className="flex flex-col gap-2">
      <ToggleGroup
        aria-label="Art style"
        spacing={2}
        className="grid w-full grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))]"
        value={[chosen]}
        onValueChange={([name]) => name && choose(name)}
      >
        {choices.map((choice) => (
          <ToggleGroupItem
            key={choice.name}
            value={choice.name}
            className="flex h-auto min-w-0 flex-col gap-0 border p-0 text-xs whitespace-normal aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:ring-1 aria-pressed:ring-primary"
          >
            <StylePicture {...choice} />
            <span className="flex min-h-9 items-center px-1 leading-tight">{choice.name}</span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {chosen === OWN && (
        <Input
          aria-label="Describe the style"
          placeholder="Like an old Game Boy game"
          maxLength={200}
          onChange={(e) => onChange(e.target.value.trim())}
        />
      )}
    </div>
  );
}

function StylePicture({ name, picture }: Choice) {
  const look = 'aspect-3/2 w-full border-b';
  if (picture) {
    const isPixelArt = picture.endsWith('.png');
    return <img src={`/styles/${picture}`} alt="" className={cn(look, 'object-cover', isPixelArt && '[image-rendering:pixelated]')} />;
  }
  const Icon = name === TEAM ? Sparkles : WandSparkles;
  return (
    <span className={cn(look, 'grid place-items-center bg-muted')}>
      <Icon className="size-5 text-clawd" />
    </span>
  );
}
