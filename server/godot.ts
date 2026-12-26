/** Godot, for 3D games and games that run on Windows. */

import { join } from 'node:path';

export const GODOT_IMAGE = 'ai-factory-godot:4.8';
export const GODOT_FILES = join(import.meta.dirname, '..', 'docker', 'godot');

export const WINDOWS_BUILDS = join('build', 'windows');

export const CHOOSING_GODOT = `Choosing an engine for a game:
- Small 2D games can be plain browser code.
- For 3D, or when the person wants a Windows game, use Godot 4.8 with the image ${GODOT_IMAGE}. It
  makes a browser version for testing and a Windows game for the person.
- 3D models are made in code or from simple shapes. No ready-made models are available.`;

export const GODOT_RULES = `How Godot games work here:
- "godot-game new" starts the project in an empty folder, with start.sh, test.sh, export settings
  and an example scene. Keep those files working.
- "godot-game check" reports script and scene errors. Run it after every change.
- There is no editor. Write scenes and GDScript as text, with typed GDScript. Keep the renderer on
  gl_compatibility, because the browser version needs it.
- The node in the group "game" has a state() function that returns a Dictionary. That is what
  window.game.state() gives to testers.
- Godot's coordinates: Y is up, and -Z is forward.
- Make it look finished: a sky and fog that set a mood, a warm key light with shadows, a few colours
  that belong together, materials with some variety, and small movements everywhere. Bare grey
  shapes are not finished.
- Movement follows delta time and feels physical: things speed up downhill and slow down uphill. The camera is smooth and never goes through things.
- The factory builds the Windows game itself. Never change build/ or .godot/ by hand.`;
