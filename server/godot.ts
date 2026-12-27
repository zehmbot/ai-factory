/** Godot, for 3D games and games that run on Windows. */

import { join } from 'node:path';

/** Godot with Blender. Change the tag whenever docker/godot changes, so everyone gets the new one. */
export const GODOT_IMAGE = 'ai-factory-godot:4.8-blender5.3-3';
export const GODOT_FILES = join(import.meta.dirname, '..', 'docker', 'godot');

export const WINDOWS_BUILDS = join('build', 'windows');

/**
 * Builds the Windows game and leaves only that one, even if a worker made another. File names on
 * Windows ignore case, so a name that differs only in case is the game itself.
 */
export const makeWindowsGame = (file: string) =>
  `godot-game windows ${file} && { find build/windows -name '*.exe' ! -iname ${file} -delete || true; }`;

export const CHOOSING_GODOT = `Choosing an engine for a game:
- Small 2D games can be plain browser code.
- For 3D, or when the person wants a Windows game, use Godot 4.8 with the image ${GODOT_IMAGE}. It
  makes a browser version for testing and a Windows game for the person.
- The factory makes the Windows game (.exe) by itself once the work is tested, and that is known to
  work. Never plan a step or a task for making, checking or serving it.
- The Technical Artist makes the 3D models in Blender, in the style the person asked for, or clean and
  low-poly if they didn't ask for one. No ready-made models are available.
- The person approves the main models in the art room before the first task starts, so tasks can use them from
  the beginning. Never plan a task for making those models. The artist can still get tasks for effects,
  animation, the world around them and smaller models.`;

export const GODOT_RULES = `How Godot games work here:
- "godot-game new" starts the project in an empty folder, with start.sh, test.sh, export settings
  and an example scene. Keep those files working.
- "godot-game check" reports script and scene errors. Run it after every change.
- There is no editor. Write scenes and GDScript as text, with typed GDScript. Keep the renderer on
  gl_compatibility, because the browser version needs it.
- The node in the group "game" has a state() function that returns a Dictionary. That is what
  window.game.state() gives to testers.
- Godot's coordinates: Y is up, and -Z is forward.
- 3D models are .glb files in models/, made by the Technical Artist. Load one with
  preload("res://models/fox.glb").instantiate(). Its front faces +Z, so turn it with
  look_at(target, Vector3.UP, true). Its fixed parts are a mesh named "body", and each moving piece is a
  node with its own name and pivot. Animate those pieces in code: walking, breathing, waving, squashing.
  Leave models/ to the artist, with the .png files Godot puts there. Models bring their own painted textures
  and outlines, so don't replace their materials. A .glb the person gave loads the same way, with its own names and
  animations.
- For a retro or pixel look in 3D, draw the game in a small SubViewport and enlarge it without smoothing.
- Make it look finished, in the approved style. Unless that style asks for something else: a sky and fog that set a mood, a warm key light with shadows, a few colours
  that belong together, materials with some variety, and small movements everywhere. Bare grey
  shapes are not finished.
- Movement follows delta time and feels physical: things speed up downhill and slow down uphill. The camera is smooth and never goes through things.
- The factory builds the Windows game itself, after testing. Never build it, not even in start.sh or
  test.sh, and don't offer it as a download. In the README, only say that the .exe is in build/windows.
- Never change build/ or .godot/ by hand.`;
