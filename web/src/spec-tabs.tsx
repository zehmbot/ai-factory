import type { Project, Proposal } from '../../server/project.ts';
import type { Tab } from './Tabs';

/** The proposal in parts that each fit on the screen. */
export function specTabs({ kind, proposal, findings }: Project): Tab[] {
  const research = { name: 'Research', content: <Points items={findings} /> };
  if (!proposal) {
    const waiting = <p>The spec appears here when the Product Manager has written it.</p>;
    return [{ name: 'Overview', content: waiting }, ...(findings.length > 0 ? [research] : [])];
  }
  const { summary, features, leftOut, play, screens, look, stack, build } = proposal;
  const overview = (
    <>
      <p>{summary}</p>
      <div className="columns">
        <List title={kind === 'game' ? 'What it has' : 'What it does'} items={features} />
        <List title="Not in the first version" items={leftOut} />
      </div>
    </>
  );
  const design = (
    <div className="columns">
      <List title="Screens" items={screens} />
      <List title="Look" items={look} />
    </div>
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

const Stack = ({ stack }: Pick<Proposal, 'stack'>) => (
  <dl className="stack">
    {stack.map(({ part, choice, why }) => (
      <div key={part}>
        <dt>{part}</dt>
        <dd>
          <b>{choice}</b> {why}
        </dd>
      </div>
    ))}
  </dl>
);

const List = ({ title, items }: { title: string; items: string[] }) => (
  <section>
    <h3>{title}</h3>
    <Points items={items} />
  </section>
);

const Points = ({ items }: { items: string[] }) => (
  <ul>
    {items.map((item) => (
      <li key={item}>{item}</li>
    ))}
  </ul>
);
