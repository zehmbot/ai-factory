type Props = { value: string; onChange: (value: string) => void };

export const RepoField = ({ value, onChange }: Props) => (
  <label className="field">
    Link to an empty repository
    <input
      type="url"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder="https://github.com/you/your-project"
      aria-describedby="repo-help"
    />
    <small id="repo-help">Nothing is sent there until you approve the finished app.</small>
  </label>
);
