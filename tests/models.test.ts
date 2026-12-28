import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { compareModel, EXAMPLE, lookAtModel, makeModel, readRecipe } from '../server/models.ts';

const folder = mkdtempSync(join(tmpdir(), 'models-'));
mkdirSync(join(folder, 'models', 'pictures'), { recursive: true });
const write = (name: string, recipe: unknown) =>
  writeFileSync(join(folder, 'models', `${name}.json`), JSON.stringify(recipe));
const report = { size: [1, 2, 3], triangles: 900, pieces: ['tail'], problems: ['"ear" floats.'] };
const blender = vi.fn(async () => ({ ok: true, output: JSON.stringify(report) }));

test('the example the artist learns from is a valid recipe', () => {
  expect(readRecipe(JSON.stringify(EXAMPLE))).toMatchObject({ description: EXAMPLE.description });
});

test.each([
  ['half a file', '{"size": [1', 'not valid JSON'],
  ['an unknown shape', { parts: [{ shape: 'blob', material: 'fur' }] }, "Expected 'box'"],
  ['a misspelled field', { parts: [{ shape: 'sphere', radius: 1, material: 'fur', bevle: 1 }] }, 'bevle'],
  ['a missing material', { parts: [{ shape: 'sphere', radius: 1, material: 'gold' }] }, '"gold" is not in materials'],
  ['a piece without a pivot', { parts: [{ shape: 'sphere', radius: 1, material: 'fur', piece: 'lid' }] }, 'Give "lid" a pivot'],
  ['a mark without a material', { marks: [{ material: 'gold', at: [0, 0, 0], size: [1, 1, 1] }] }, '"gold" is not in materials'],
  ['a pattern without a texture', { texture: undefined }, 'need a texture'],
  ['an unknown pattern', { materials: { fur: { color: '#ffffff', pattern: 'lava' } } }, 'pattern'],
  ['no parts at all', { parts: [] }, 'at least one part'],
  ['voxels with another look', { voxels: { body: { size: 0.1 } } }, 'the look "facets"'],
  ['an unknown voxel group', { parts: [{ shape: 'sphere', radius: 1, material: 'fur', voxel: 'body' }] }, '"body" is not in voxels'],
  ['a voxel group without a pivot', { texture: { look: 'facets' }, voxels: { body: { size: 0.1, piece: 'lid' } } }, 'Give "lid" a pivot'],
])('%s is explained', (_, change, message) => {
  const text = typeof change === 'string' ? change : JSON.stringify({ ...EXAMPLE, ...change });
  expect(readRecipe(text)).toContain(message);
});

test('the artist sees the size, the problems and the pictures', async () => {
  write('fox', EXAMPLE);
  writeFileSync(join(folder, 'models', 'pictures', 'fox-views.jpg'), 'jpg');
  const made = await makeModel(folder, 'fox', blender);
  expect(blender).toHaveBeenCalledWith('make-model fox');
  expect(made.text).toContain('1 × 2 × 3 m, 900 triangles');
  expect(made.text).toContain('"ear" floats.');
  expect(made.sheet?.toString()).toBe('jpg');
  expect(made.model).toMatchObject({ name: 'fox', description: EXAMPLE.description });
});

test('a bad name or recipe never reaches Blender', async () => {
  blender.mockClear();
  write('bad', { ...EXAMPLE, parts: [] });
  for (const name of ['fox; rm -rf /', '../fox', 'ghost', 'bad']) {
    // oxlint-disable-next-line no-await-in-loop -- one after another
    expect((await makeModel(folder, name, blender)).model, name).toBeNull();
  }
  expect(blender).not.toHaveBeenCalled();
});

test('a recipe can lean on a script, but only one that exists', async () => {
  blender.mockClear();
  write('cloak', { ...EXAMPLE, parts: [], script: true });
  expect((await makeModel(folder, 'cloak', blender)).text).toContain('Write the script to models/cloak.py');
  expect(blender).not.toHaveBeenCalled();
  writeFileSync(join(folder, 'models', 'cloak.py'), 'add([], [], "fur")');
  expect((await makeModel(folder, 'cloak', blender)).model).not.toBeNull();
});

test('a character is made by its own script, and the artist sees how it moves', async () => {
  const frog = { character: true, description: 'A frog', size: [1, 2, 1], stage: { toon: true, pixelate: 2, sky: '#14788f' } };
  expect(readRecipe(JSON.stringify({ ...frog, parts: [] }))).toContain('parts');
  expect(readRecipe(JSON.stringify({ ...frog, stage: { pixelate: 50 } }))).toContain('pixelate');
  write('frog', frog);
  blender.mockClear();
  expect((await makeModel(folder, 'frog', blender)).text).toContain('Write the script to models/frog.py');
  expect(blender).not.toHaveBeenCalled();
  writeFileSync(join(folder, 'models', 'frog.py'), 'bones()');
  writeFileSync(join(folder, 'models', 'pictures', 'frog-moves.jpg'), 'moves');
  blender.mockResolvedValueOnce({ ok: true, output: JSON.stringify({ ...report, animations: ['Idle', 'Run'] }) });
  const made = await makeModel(folder, 'frog', blender);
  expect(blender).toHaveBeenCalledExactlyOnceWith('make-model character frog');
  expect(made.moves?.toString()).toBe('moves');
  expect(made.text).toContain('one per row: Idle, Run');
  expect(made.model).toMatchObject({ animations: ['Idle', 'Run'], stage: frog.stage });
});

test('a model is put beside your picture, and nothing else reaches the command', async () => {
  blender.mockClear();
  const view = { name: 'fox', picture: 'fox-sheet.png', left: 0, top: 0.1, right: 0.5, bottom: 0.9, turn: -25, tilt: 8 };
  expect((await compareModel(folder, view, ['fox-sheet.png'], blender)).text).toContain('make_model first');
  writeFileSync(join(folder, 'models', 'fox.glb'), '');
  writeFileSync(join(folder, 'models', 'pictures', 'fox-compared.jpg'), 'both');
  expect((await compareModel(folder, view, ['fox-sheet.png'], blender)).sheet?.toString()).toBe('both');
  expect(blender).toHaveBeenCalledExactlyOnceWith('make-model compare fox fox-sheet.png 0 0.1 0.5 0.9 -25 8');
  for (const bad of [{ picture: 'x.png; reboot' }, { name: '../fox' }, { right: 0 }, { turn: Number.NaN }]) {
    // oxlint-disable-next-line no-await-in-loop -- one after another
    expect((await compareModel(folder, { ...view, ...bad }, ['fox-sheet.png'], blender)).sheet).toBeNull();
  }
  expect(blender).toHaveBeenCalledTimes(1);
});

test('the artist can look at a model you gave, and at nothing else', async () => {
  blender.mockClear();
  const seen = await lookAtModel(folder, ['car.glb'], 'car.glb', blender);
  expect(blender).toHaveBeenCalledWith('make-model look car.glb');
  expect(seen.text).toContain('Pieces: tail.');
  expect((await lookAtModel(folder, ['car.glb'], 'car.glb; reboot', blender)).text).toBe('Choose one of: car.glb.');
  expect(blender).toHaveBeenCalledTimes(1);
});
