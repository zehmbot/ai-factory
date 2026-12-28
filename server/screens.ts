/** The screens of a game: a small project of their own while the user reviews them, then part of the game. */

import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { z } from 'zod';
import { GIVEN } from './given-files.ts';
import { isInside, type Kit } from './kit.ts';
import type { LiveApp } from './live-app.ts';

/** The project that shows the screens one by one. The game's own project leaves this folder out. */
export const SCREENS = 'screens';
/** The screens themselves, in the project above and later in the game. */
const UI = 'ui';
const SETTLE_MS = 2500;

const Name = z.string().regex(/^[a-z][a-z0-9_-]{0,40}$/);
const Reports = z.array(z.object({ name: z.string(), wide: z.number(), tall: z.number(), edges: z.number().nullable() }));

export const screenPicture = (name: string) => join(SCREENS, 'pictures', `${name}.jpg`);
/** Where one screen is shown in the running project. */
export const screenAddress = (name: string) => `/?screen=${name}`;

/** Sets the project up, with the approved look to work from. */
export async function prepareScreens(folder: string, models: string[], run: NonNullable<Kit['run']>) {
  const home = join(folder, SCREENS);
  await mkdir(join(home, 'pictures'), { recursive: true });
  await mkdir(join(home, 'look'), { recursive: true });
  // Keeps Godot from adding this project to the game, and these pictures to this project.
  for (const quiet of ['', 'pictures', 'look', GIVEN]) {
    // oxlint-disable-next-line no-await-in-loop -- four small files
    if (existsSync(join(home, quiet))) await writeFile(join(home, quiet, '.gdignore'), '');
  }
  if (existsSync(join(folder, GIVEN))) await cp(join(folder, GIVEN), join(home, GIVEN), { recursive: true });
  const sample = join(folder, 'sample', 'picture.jpg');
  if (existsSync(sample)) await cp(sample, join(home, 'backdrop.jpg'));
  for (const name of models) {
    const picture = join(folder, 'models', 'pictures', `${name}.jpg`);
    // oxlint-disable-next-line no-await-in-loop -- a few small files
    if (existsSync(picture)) await cp(picture, join(home, 'look', `${name}.jpg`));
  }
  const { ok, output } = await run('godot-game screens && godot-game check');
  return { ok, output };
}

const TEXT_FILES = new Set(['.tscn', '.tres', '.gd', '.gdshader', '.gdshaderinc', '.svg']);

/**
 * Changes only when something the screen is made of does. Pictures of it can't tell, because leaves fall and
 * lights flicker a little differently every time.
 */
export async function printOf(folder: string, name: string) {
  const home = join(folder, SCREENS);
  const all = (await readdir(join(home, UI), { recursive: true }).catch(() => [])).map((file) => `${UI}/${file.replaceAll('\\', '/')}`);
  const texts = new Map<string, string>();
  for (const file of all) {
    // oxlint-disable-next-line no-await-in-loop -- a few dozen small files
    if (TEXT_FILES.has(extname(file))) texts.set(file, await readFile(join(home, file), 'utf8'));
  }
  /** Scripts can be used by the name they give themselves. */
  const named = [...texts].flatMap(([file, text]) => {
    const own = /^class_name\s+(\w+)/m.exec(text)?.[1];
    return own ? [{ file, used: new RegExp(`\\b${own}\\b`) }] : [];
  });
  const used = new Set([`${UI}/${name}.tscn`]);
  for (const file of used) {
    const text = texts.get(file) ?? '';
    // A name put together while the game runs, such as "res://ui/leaf-%d.png", counts for all it could mean.
    const starts = [...text.matchAll(/res:\/\/([^"'\s%{]+)/g)].map((match) => match[1]!);
    for (const other of all) if (starts.some((start) => other === start || (extname(start) === '' && other.startsWith(start)))) used.add(other);
    for (const script of named) if (script.used.test(text)) used.add(script.file);
  }
  const print = createHash('sha256');
  for (const file of [...used].toSorted()) {
    // oxlint-disable-next-line no-await-in-loop -- in order
    print.update(file).update(await readFile(join(home, file)).catch(() => ''));
  }
  return print.digest('hex');
}

/** Takes a picture of every screen. Returns the names of those that open. */
export async function photograph(folder: string, names: string[], app: LiveApp) {
  const opened = new Set<string>();
  await app.close();
  for (const name of names) {
    // oxlint-disable-next-line no-await-in-loop -- there is one browser
    const { read, pictures } = await app.visit({
      path: screenAddress(name),
      actions: [{ do: 'wait', ms: SETTLE_MS }],
      read: 'window.game?.state().made',
    });
    const picture = pictures.at(-1);
    if (read !== 'true' || !picture) continue;
    // oxlint-disable-next-line no-await-in-loop -- there is one browser
    await writeFile(join(folder, screenPicture(name)), picture);
    opened.add(name);
  }
  return opened;
}

/** Hands the screens to the game, or a change made in the game back to the project that shows them. */
export async function copyScreens(folder: string, to: 'game' | 'project') {
  const [own, shown] = [join(folder, UI), join(folder, SCREENS, UI)];
  const [from, target] = to === 'game' ? [shown, own] : [own, shown];
  if (!existsSync(from)) return;
  await rm(target, { recursive: true, force: true });
  await cp(from, target, { recursive: true });
}

export type MadePictures = { text: string; picture: Buffer | null };

const failed = (text: string): MadePictures => ({ text, picture: null });

/** Runs ui/<name>.py, which draws frames, buttons and icons. */
export async function makePictures(folder: string, name: string, run: NonNullable<Kit['run']>): Promise<MadePictures> {
  if (!Name.safeParse(name).success) return failed('Use small letters, digits, - and _ in the name.');
  const read = async (file: string) => (isInside(folder, file) ? readFile(join(folder, file)).catch(() => null) : null);
  if (!(await read(join(UI, `${name}.py`)))) return failed(`Write the script to ${UI}/${name}.py first.`);
  const { ok, output } = await run(`make-pictures ${name}`);
  if (!ok) return failed(`The script stopped.\n${output}`);
  const lines = Reports.parse(JSON.parse(output)).map(
    ({ name: file, wide, tall, edges }) => `- ${UI}/${file}.png: ${wide} × ${tall}${edges ? `, texture margins ${edges}` : ''}`,
  );
  return {
    text: ['Drew these. The picture shows them enlarged, in this order:', ...lines].join('\n'),
    picture: await read(join(UI, 'pictures', `${name}.png`)),
  };
}

export const UI_GUIDE = `How you make the screens of a game:
- Each screen is a Godot scene, ${UI}/<name>.tscn, with its script ${UI}/<name>.gd. Its root is a Control that fills
  the window. They share ${UI}/theme.tres, so every button, frame and letter looks alike. Everything a screen
  needs is inside ${UI}/, and is loaded from res://${UI}/. The game uses these files exactly as they are.
- Screens know nothing about the game. The game fills them through functions with clear names, such as
  show_values(health, wave), and hears from them through signals, such as start_pressed. Every screen also has
  preview(), which fills it with believable values, so it can be seen without the game.
- Look at a screen with try_app at the path /?screen=<name>. Set restart to true after a change. Time stands still
  between your calls, so wait 2000 ms before you judge it, because screens fade in. Try the buttons with the
  mouse, and with the arrow keys and Enter.
- backdrop.jpg, if there is one, is a picture of the game and lies behind your screens, as the game will. The
  pictures in look/ show its models. If the person gave pictures of screens they like, look at them with Read
  first. They decide layout, frames and mood, but never copy another game's art, names or logos.

Letters:
- /opt/fonts/ has free fonts, each in a folder with its licence. Copy the .woff2 and its LICENSE into ${UI}/fonts/. Never
  draw letters yourself, and never use Godot's own font.
  Pixel: pixelify-sans, press-start-2p, silkscreen, vt323, jersey-10. Fantasy: cinzel, cinzel-decorative,
  medievalsharp, uncial-antiqua, metamorphous, almendra. Loud and funny: bangers, luckiest-guy, lilita-one,
  chango. Horror: creepster, nosifer, special-elite. Future: orbitron, rajdhani, audiowide, russo-one. Friendly and easy
  to read: fredoka, nunito, baloo-2, alegreya, amatic-sc.
- One font with character for the title and headings, and one that is easy to read for the rest. For pixel fonts, turn
  off antialiasing and subpixel positioning in the .import settings or a FontFile, and use whole multiples of
  their own size: 8 for press-start-2p and silkscreen, 10 for jersey-10, 16 for the others.
- In a window of 1280 × 720 nothing is smaller than 20 pixels. Text stands on a calm, plain surface or has an
  outline, and differs strongly in lightness from what is behind it.

Frames, buttons and icons:
- For pixel styles, draw them with a script, ${UI}/<name>.py, and make_pictures. First read the example with the run
  tool: cat /opt/picture-maker/example_pictures.py. The functions are in /opt/picture-maker/picture.py. Draw small and save
  bigger, with the same size of pixel everywhere, and turn off texture filtering (texture_filter = nearest).
  Learn the technique, not its wood and iron: materials and shapes come from this game's own world.
- For smooth styles, write .svg files or use StyleBoxFlat with borders, corners and shadows. Godot opens .svg files.
- A frame that stretches is a StyleBoxTexture with the texture margins make_pictures reports.
- Never use emoji or letters as icons.

Design:
- Decide first what this game's screens are made of, such as carved stone, torn paper, brass or light in the mist, and
  take it through every screen. A dark box with rounded corners and white text is not a design.
- Each screen has one main thing to look at and one main button. The rest is smaller and quieter. Few words.
- Start: the name of the game as a real logo with its own shape, depth and ornament, not just typed text. The game
  stays visible behind it.
- During play: only what the player needs right now, along the edges, the middle stays free. Show amounts with
  pictures and bars rather than numbers. Whatever is in danger draws attention by itself.
- Menus, pause and the end: a frame over the darkened game. Winning and losing feel different at first sight.
- Line everything up on a grid of 8 pixels, with generous space, and the same distance from every edge of the window. Use
  containers and anchors, so it also fits 1920 × 1080 and a window that is less wide.
- It feels alive: screens come in within 0.4 seconds, buttons grow or shine under the mouse, press in when clicked,
  and one is chosen from the start for the keyboard. Values move to their new amount instead of jumping.
- Before you finish, look at each screen once more beside the others: same frames, same letters, same distances, nothing
  cut off, nothing overlapping, no spelling mistakes.`;
