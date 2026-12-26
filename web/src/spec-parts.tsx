import type { Project, Proposal } from '../../server/project.ts';
import type { Part } from './Parts';
import { StyleCard } from './StyleCard';

/** The proposal in parts that each fit on the screen. */
export function specParts(project: Project): Part[] {
  const { kind, proposal, findings } = project;
  const research = { name: 'Research', content: <Points items={findings} /> };
  if (!proposal) {
    const waiting = (
      <p className="text-muted-foreground">The spec appears here when the Product Manager has written it.</p>
    );
    return [{ name: 'Overview', content: waiting }, ...(findings.length > 0 ? [research] : [])];
  }
  const { summary, features, leftOut, play, screens, look, style, stack, build } = proposal;
  const overview = (
    <>
      <p className="leading-relaxed">{summary}</p>
      {style && <StyleCard project={project} style={style} />}
      <Columns>
        <List title={kind === 'game' ? 'What it has' : 'What it does'} items={features} />
        <List title="Not in the first version" items={leftOut} />
      </Columns>
    </>
  );
  const design = (
    <Columns>
      <List title="Screens" items={screens} />
      <List title="Look" items={look} />
    </Columns>
  );
  return [
    { name: 'Overview', content: overview },
    ...(play.length > 0 ? [{ name: 'How it plays', content: <Points items={play} /> }] : []),
    ...(screens.length > 0 ? [{ name: 'Design', content: design }] : []),
    ...(stack.length > 0 ? [{ name: 'Stack', content: <Stack stack={stack} /> }] : []),
    ...(build.length > 0 ? [{ name: 'Steps', content: <Points items={build} /> }] : []),
    research,
  ];
}

const Columns = ({ children }: { children: React.ReactNode }) => (
  <div className="grid gap-x-8 gap-y-5 xl:grid-cols-2">{children}</div>
);

const Stack = ({ stack }: Pick<Proposal, 'stack'>) => (
  <dl className="grid divide-y">
    {stack.map(({ part, choice, why }) => (
      <div key={part} className="grid gap-1 py-3 first:pt-0 sm:grid-cols-[10rem_1fr] sm:gap-4">
        <dt className="text-muted-foreground first-letter:uppercase">{part}</dt>
        <dd className="grid gap-1">
          <span className="font-medium">{choice}</span>
          <span className="leading-relaxed text-muted-foreground">{why}</span>
        </dd>
      </div>
    ))}
  </dl>
);

const List = ({ title, items }: { title: string; items: string[] }) => (
  <section className="flex flex-col gap-2.5">
    <h3 className="font-medium">{title}</h3>
    <Points items={items} />
  </section>
);

const Points = ({ items }: { items: string[] }) => (
  <ul className="flex flex-col gap-2">
    {items.map((item) => (
      <li key={item} className="flex gap-2.5 leading-relaxed before:mt-[0.55em] before:size-1.5 before:shrink-0 before:bg-clawd">
        <span>{item}</span>
      </li>
    ))}
  </ul>
);
