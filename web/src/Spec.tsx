import type { Project } from '../../server/project.ts';

/** The proposal, with the parts most people skip folded away. */
export function Spec({ project }: { project: Project }) {
  const { proposal, findings } = project;
  if (!proposal) {
    return (
      <>
        <p>The spec appears here when the Product Manager has written it.</p>
        <More title="Research" items={findings} />
      </>
    );
  }
  return (
    <>
      <p>{proposal.summary}</p>
      {proposal.play.length > 0 && (
        <>
          <h3>How it plays</h3>
          <Points items={proposal.play} />
        </>
      )}
      <h3>What it {project.kind === 'game' ? 'has' : 'does'}</h3>
      <Points items={proposal.features} />
      <h3>Not in the first version</h3>
      <Points items={proposal.leftOut} />
      {proposal.stack.length > 0 && (
        <>
          <h3>Stack</h3>
          <dl className="stack">
            {proposal.stack.map(({ part, choice, why }) => (
              <div key={part}>
                <dt>{part}</dt>
                <dd>
                  <b>{choice}</b> {why}
                </dd>
              </div>
            ))}
          </dl>
        </>
      )}
      <More title="Screens" items={proposal.screens} />
      <More title="Look" items={proposal.look} />
      <More title="How it gets built" items={proposal.build} />
      <More title="Research" items={findings} />
    </>
  );
}

const Points = ({ items }: { items: string[] }) => (
  <ul>
    {items.map((item) => (
      <li key={item}>{item}</li>
    ))}
  </ul>
);

const More = ({ title, items }: { title: string; items: string[] }) =>
  items.length > 0 && (
    <details>
      <summary>{title}</summary>
      <Points items={items} />
    </details>
  );
