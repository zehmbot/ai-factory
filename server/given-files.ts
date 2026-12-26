/** Files the user gives the team: pictures, 3D models, sounds and fonts. */

import { existsSync } from 'node:fs';
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { extname, join, relative } from 'node:path';
import { isInside } from './kit.ts';
import type { GivenFile } from './project.ts';
import { Trouble } from './trouble.ts';

/** The folder in a project where the user's files are. */
export const GIVEN = 'given';
export const BIGGEST_FILE = 50 * 1024 * 1024;
const MOST_FILES = 60;

type Check = (start: Buffer) => boolean;
const starts =
  (text: string, at = 0): Check =>
  (start) =>
    start.subarray(at, at + text.length).toString('latin1') === text;
const riff =
  (kind: string): Check =>
  (start) =>
    starts('RIFF')(start) && starts(kind, 8)(start);

/** A file must really be what its name says. */
const TYPES: Record<string, { kind: GivenFile['kind']; mime?: string; fits: Check[] }> = {
  '.png': { kind: 'picture', mime: 'image/png', fits: [starts('\x89PNG')] },
  '.jpg': { kind: 'picture', mime: 'image/jpeg', fits: [starts('\xff\xd8\xff')] },
  '.jpeg': { kind: 'picture', mime: 'image/jpeg', fits: [starts('\xff\xd8\xff')] },
  '.webp': { kind: 'picture', mime: 'image/webp', fits: [riff('WEBP')] },
  '.gif': { kind: 'picture', mime: 'image/gif', fits: [starts('GIF8')] },
  '.glb': { kind: 'model', fits: [starts('glTF')] },
  '.mp3': { kind: 'sound', fits: [starts('ID3'), (b) => b[0] === 0xff && (b[1]! & 0xe0) === 0xe0] },
  '.wav': { kind: 'sound', fits: [riff('WAVE')] },
  '.ogg': { kind: 'sound', fits: [starts('OggS')] },
  '.ttf': { kind: 'font', fits: [starts('\0\x01\0\0'), starts('true')] },
  '.otf': { kind: 'font', fits: [starts('OTTO')] },
  '.woff2': { kind: 'font', fits: [starts('wOF2')] },
};

export const pictureType = (name: string) => TYPES[extname(name)]?.mime ?? null;

/** Saves a file under a simple name of its own, which is safe to use in commands and links. */
export async function keepFile(home: string, name: string, bytes: Buffer, others: GivenFile[]): Promise<GivenFile> {
  const ending = extname(name).toLowerCase();
  const type = TYPES[ending];
  if (!type) throw new Trouble(`The team can’t use “${name}”. Add pictures, .glb models, sounds or fonts.`);
  if (bytes.length > BIGGEST_FILE) throw new Trouble(`“${name}” is too big. A file can be up to 50 MB.`);
  if (!type.fits.some((fits) => fits(bytes))) {
    throw new Trouble(`“${name}” is damaged, or isn’t really a ${ending} file.`);
  }
  if (others.length >= MOST_FILES) throw new Trouble(`A project can have up to ${MOST_FILES} files.`);

  const plain = name.slice(0, -ending.length).toLowerCase().replaceAll(/[^a-z0-9]+/g, '-');
  const stem = plain.replaceAll(/^-|-$/g, '').slice(0, 60) || type.kind;
  const taken = new Set(others.map((file) => file.name));
  let ownName = stem + ending;
  for (let n = 2; taken.has(ownName); n++) ownName = `${stem}-${n}${ending}`;

  await mkdir(home, { recursive: true });
  const path = join(GIVEN, ownName);
  if (!isInside(home, path)) throw new Trouble('The factory can’t save in this project’s folder.');
  await mkdir(join(home, GIVEN), { recursive: true });
  await writeFile(join(home, path), bytes);
  return { name: ownName, kind: type.kind };
}

const LEFT_BEHIND = new Set([`sample/${GIVEN}`, 'sample/.godot', 'sample/build', 'sample/node_modules']);

/** Files wait next to the factory's own until the project has a folder. */
export async function moveFiles(from: string, home: string) {
  if (!existsSync(from)) return;
  const filter = (path: string) => !LEFT_BEHIND.has(relative(from, path).replaceAll('\\', '/'));
  await cp(from, home, { recursive: true, filter });
  await rm(from, { recursive: true, force: true });
}

export const describeFiles = (files: GivenFile[]) => `Files the person gave you, in ${GIVEN}/:
${files.map(({ name, kind }) => `- ${name} (${kind})`).join('\n')}

How to use them:
- If you have file tools, look at the pictures with Read before you judge them or use them.
- What the person says decides whether you use a file as it is or only follow its style. If they don't
  say, use what fits, and tell them what you did with it.
- Never change or delete the originals. Copy a file to where it is needed, and work on the copy.
- You can't hear sounds or see fonts here. Go by their names, and say so if it matters.`;
