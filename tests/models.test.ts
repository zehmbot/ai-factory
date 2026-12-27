import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { EXAMPLE, lookAtModel, makeModel, readRecipe } from '../server/models.ts';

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

test('the artist can look at a model you gave, and at nothing else', async () => {
  blender.mockClear();
  const seen = await lookAtModel(folder, ['car.glb'], 'car.glb', blender);
  expect(blender).toHaveBeenCalledWith('make-model look car.glb');
  expect(seen.text).toContain('Pieces: tail.');
  expect((await lookAtModel(folder, ['car.glb'], 'car.glb; reboot', blender)).text).toBe('Choose one of: car.glb.');
  expect(blender).toHaveBeenCalledTimes(1);
});
