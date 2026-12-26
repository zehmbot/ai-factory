/** Opens things on the user's own screen, in front of the browser they clicked in. */

import { spawn } from 'node:child_process';
import { dirname } from 'node:path';
import { command } from './command.ts';
import { Trouble } from './trouble.ts';

/**
 * Windows opens new windows behind the one in use when a background program asks for them. This
 * waits for the window and raises it. Names travel as environment variables, so a folder name can
 * never be read as part of the script.
 */
const RAISE = `
Add-Type -Namespace Factory -Name Windows -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr window, int how);
[DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int w, int h, uint flags);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
[DllImport("user32.dll")] public static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);
'@
function Find-Window {
  if ($env:FACTORY_PROGRAM) { return (Get-Process -Id $env:FACTORY_PROGRAM -ErrorAction Stop).MainWindowHandle }
  $folders = (New-Object -ComObject Shell.Application).Windows() | Where-Object { $_.Document.Folder.Self.Path -eq $env:FACTORY_FOLDER }
  ($folders | Sort-Object Visible | Select-Object -Last 1).HWND
}
$window = 0
for ($i = 0; $i -lt 50 -and -not [int64]$window; $i++) { Start-Sleep -Milliseconds 200; $window = Find-Window }
if (-not [int64]$window) { exit 1 }
$restore = 9; $keepPlace = 0x43; $alt = 0x12; $release = 2
[void][Factory.Windows]::ShowWindow($window, $restore)
[void][Factory.Windows]::SetWindowPos($window, -1, 0, 0, 0, 0, $keepPlace)
[void][Factory.Windows]::SetWindowPos($window, -2, 0, 0, 0, 0, $keepPlace)
# Windows lets a program take the focus only just after a key press.
[Factory.Windows]::keybd_event($alt, 0, 0, [UIntPtr]::Zero)
[void][Factory.Windows]::SetForegroundWindow($window)
[Factory.Windows]::keybd_event($alt, 0, $release, [UIntPtr]::Zero)
`;

const raise = (target: { FACTORY_PROGRAM: string } | { FACTORY_FOLDER: string }) =>
  command('powershell.exe', ['-NoProfile', '-Command', RAISE], { env: { ...process.env, ...target } });

/** Opens the file's folder with the file selected. */
export async function showInFolder(file: string) {
  const visible = { windowsHide: false, windowsVerbatimArguments: true };
  // Explorer reports failure even when it works.
  await command('explorer.exe', [`/select,"${file}"`], visible);
  const { ok } = await raise({ FACTORY_FOLDER: dirname(file) });
  if (!ok) throw new Trouble(`Windows couldn’t open the folder. The game is in ${dirname(file)}.`);
}

/** Starts the game directly on this PC. It keeps running when the factory closes. */
export async function startGame(file: string) {
  const game = spawn(file, { cwd: dirname(file), detached: true, stdio: 'ignore' });
  await new Promise<void>((resolve, reject) => {
    game.once('error', reject);
    game.once('spawn', resolve);
  }).catch(() => {
    throw new Trouble('Windows couldn’t start the game. Open its folder and try it there.');
  });
  game.unref();
  const { ok } = await raise({ FACTORY_PROGRAM: String(game.pid) });
  if (!ok) throw new Trouble('The game didn’t open. Tell the team in the meeting room.');
}
