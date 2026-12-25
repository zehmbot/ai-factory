# AI factory

A pixel-art office where a crew of Claude agents turns your idea into a project.

You describe a web app. The Trend Researcher, Product Manager, CTO and UI Designer work on it at
their desks, then meet you in the meeting room with a spec. You ask for changes or approve it.
Approved specs are saved in `ai-factory-projects` in your user folder.

Writing the code is the next milestone, so the developers, tester and reviewer are still asleep.

## Start it

Double-click `start.cmd`. You need [Node.js](https://nodejs.org) 24 or newer and
[Claude Code](https://code.claude.com), signed in to your Claude plan. No API key is used.

The factory only answers to this PC. A Claude plan sign-in is for your own use, so other people
need their own setup.

## How it fits together

Everything is TypeScript: Node.js and Hono for the server, React and Vite for the interface, the
Claude Agent SDK for the workers, and SQLite for saved projects.

| Part | Job |
|---|---|
| `server/factory.ts` | Moves a project from idea to approved spec, and resumes after a restart |
| `server/briefs.ts` | What each worker is asked, and the shape of the answer |
| `server/worker.ts` | Runs one worker with its own model, effort and tools |
| `server/roles/` | Role descriptions |
| `server/project.ts` | What a project is, shared by the server and the interface |
| `server/app.ts` | Local web server |
| `web/src/` | The interface, with all the pixel art in `art/` |

## Work on it

```
npm run check
npm test
```

For live reloading of the interface, keep `npm start` running and open `npm run dev` beside it.

Role descriptions come from [agency-agents](https://github.com/msitarzewski/agency-agents) under the
MIT licence in `server/roles/LICENSE`. Clawd is Anthropic's character.
