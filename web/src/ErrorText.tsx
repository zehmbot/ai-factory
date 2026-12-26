/** What went wrong, next to the thing that caused it. */
export const ErrorText = ({ children }: { children: string }) =>
  children && (
    <p role="alert" className="text-sm text-destructive">
      {children}
    </p>
  );
