import { command } from './command.ts';

/**
 * Windows' own folder window. The texts travel as environment variables, so a folder name can never
 * be read as part of the script.
 */
const SCRIPT = `
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms
$front = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true }
$window = New-Object System.Windows.Forms.FolderBrowserDialog
$window.Description = $env:FACTORY_TITLE
$window.SelectedPath = $env:FACTORY_FOLDER
if ($window.ShowDialog($front) -eq 'OK') { $window.SelectedPath }
`;

export const canChooseFolder = process.platform === 'win32';

/** The folder the user picked, or null if they closed the window. */
export async function chooseFolder(current: string) {
  const env = {
    ...process.env,
    FACTORY_TITLE: 'Where should the factory save your projects?',
    FACTORY_FOLDER: current,
  };
  const args = ['-NoProfile', '-STA', '-Command', SCRIPT];
  const { ok, output } = await command('powershell.exe', args, { env });
  return ok && output ? output : null;
}

/** Opens the file's folder with the file selected. Explorer reports failure even when it works. */
export const showInExplorer = (file: string) => command('explorer.exe', [`/select,${file}`]);
