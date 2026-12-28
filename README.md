# AI factory

A pixel-art office where a crew of Claude agents turns your idea into a
working web app or browser game.

1. **You describe an idea** and pick web app or game. For a game you also choose an art style, or leave it to the team. The right crew researches it, writes a spec, and discusses which stack fits.
2. **You approve the spec and the stack** in the meeting room, or ask for changes. For a game, the
   team says honestly how well it can make the art style and shows a sample picture, and you can still change it.
   You can also give the team files in the chat: pictures, .glb models, sounds and fonts.
3. **For a game made with Godot, you approve the models, the screens and the sounds** before the game is built. In
   the art room you turn each model around, play its animations, try the screens, and talk to whoever makes them. In
   the sound room you listen to every
   effect and the music, and talk to the Sound Designer.
4. **The team builds it.** The developers write the code, the Test Engineer uses the app in a real
   browser, and the Code Reviewer reads the code. Problems go back to the developers.
5. **You try the app and approve it.** If you gave the project a GitHub repository, it is sent there
   only then.

## Start it

Double-click `start.cmd`. You need:

- [Node.js](https://nodejs.org) 24 or newer
- [Claude Code](https://code.claude.com), signed in to your Claude plan (no API key is used)
- [Docker Desktop](https://www.docker.com/products/docker-desktop/), where the crew's code runs
- [Git](https://git-scm.com) and Google Chrome or Microsoft Edge

3D games and Windows games are made with [Godot](https://godotengine.org), and their 3D models with
[Blender](https://www.blender.org). The first one takes several extra minutes, because the factory
downloads both into Docker (about 1 GB). Nothing gets installed on your PC.

A Claude plan sign-in is for your own use, so other people need their own setup.

## Where things are saved

Projects go to `ai-factory-projects` in your user folder, or to the folder you choose in Settings.
Each project has its own folder, and its history is in `.history` next to it. To get a normal copy
with its history, run `git clone .history/<project>.git`.

The factory's own files, such as your settings, are in `.ai-factory` in your user folder.

## Safety

- The crew's code runs in a Docker container that can see its own project folder and no other files
  on this PC. It can use the internet.
- A finished Windows game is a normal program: when you start it, it runs outside Docker.
- Workers can only read and write inside the project folder.
- The factory answers only to the browser that `start.cmd` opened, so an app can't approve itself.

## How it fits together

Everything is TypeScript, except the kits in `docker/godot/` that make models, sounds and pictures. They use the Python that comes with
Blender. The server uses Node.js and Hono, the interface React with Tailwind CSS, shadcn/ui and three.js, the
workers the Claude Agent SDK, and saved projects SQLite.

| Part | Job |
|---|---|
| `server/factory.ts` | Moves a project through its stages, and resumes after a restart |
| `server/crews.ts` | Who works on each kind of project |
| `server/project.ts` | What a project is and which stage it is in, shared with the interface |
| `server/records.ts` | Creates and upgrades saved projects, and writes `SPEC.md` |
| `server/briefs.ts` | What each worker is asked, and the shape of the answer |
| `server/worker.ts` | Runs one worker with its own model and effort |
| `server/why-stopped.ts` | Why a worker stopped, such as a plan limit or a full memory, in plain words |
| `server/paces.ts` | Remembers how long jobs take, to estimate the time left |
| `server/settings.ts` | What you can change on the Settings page |
| `server/kit.ts` | The tools a worker gets, and the walls around them |
| `server/workshop.ts` | Runs the crew's code in Docker |
| `server/browser.ts` | The browser workers try things in. For games, time stands still between their moves |
| `server/models.ts` | The recipes 3D models are made from, and the guide the Technical Artist follows |
| `server/screens.ts` | Sets up, photographs and hands over the screens, and the guide for making good ones |
| `server/sounds.ts` | Runs the sound scripts, and the guide for making good ones |
| `server/samples.ts` | Makes the sample picture of a game's art style, beside the meeting |
| `server/given-files.ts` | Checks and keeps the files you give the team |
| `docker/godot/` | Godot and Blender in Docker, with a starting point for new games |
| `docker/godot/model-maker/` | Builds the models: props and voxel art from recipes (`build.py`), and animated characters from scripts (`character.py`) |
| `docker/godot/sound-maker/` | Makes sound effects and music from scripts, with models of real things such as strings, metal and throats |
| `docker/godot/picture-maker/` | Draws frames, buttons and icons for the screens of games |
| `docker/godot/screens/` | A small Godot project that shows the screens one by one |
| `server/history.ts` | Saves work with git and sends it to GitHub |
| `server/open-on-pc.ts` | Starts a Windows game or shows it in its folder |
| `server/app.ts` | Local web server |
| `web/src/` | The interface. The office seen from above is in `floor/`, other pixel art in `art/`, shadcn/ui parts in `components/ui/` |

## Work on it

```
npm run check
npm test
```

For live reloading of the interface, keep the factory running and open `npm run dev` beside it.

To add a kind of project, add its crew to `server/crews.ts`, its rules to `server/briefs.ts`, and its
characters to `web/src/art/` and `web/src/floor/`.

The fonts for games come from [Fontsource](https://fontsource.org), each under its own open licence, which is copied into the
game with it.

Role descriptions come from [agency-agents](https://github.com/msitarzewski/agency-agents) under the
MIT licence in `server/roles/LICENSE`, except the Game Developer, which was written for this project. The
advice on making good models in `server/models.ts` draws on the MIT-licensed skills
[EL4CTEO/blender-skills](https://github.com/EL4CTEO/blender-skills) and
[arjun988/blender-skills](https://github.com/arjun988/blender-skills). Clawd is Anthropic's character.
