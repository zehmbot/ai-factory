import { execFile } from 'node:child_process';

export type Outcome = { ok: boolean; missing: boolean; output: string };

/** Runs a program without a shell. A failing program is an outcome, not an exception. */
export function command(
  program: string,
  args: string[],
  options: { signal?: AbortSignal; timeout?: number; env?: NodeJS.ProcessEnv } = {},
) {
  return new Promise<Outcome>((resolve) => {
    const settings = { maxBuffer: 32 * 1024 * 1024, windowsHide: true, ...options };
    execFile(program, args, settings, (error, stdout, stderr) =>
      resolve({
        ok: !error,
        missing: error?.code === 'ENOENT',
        output: `${stdout}${stderr}`.trim(),
      }),
    );
  });
}
