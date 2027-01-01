/** Moves each project from idea to approved spec to working app, and survives restarts. */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';
import { BRIEFS, pieceTask, screensTask, soundsTask, writePrompt, type Brief } from './briefs.ts';
import { openAppBrowser } from './browser.ts';
import { canChooseFolder } from './choose-folder.ts';
import { CREWS, type DeveloperId, type Kind, type RoleId } from './crews.ts';
import { Desks } from './desks.ts';
import { GIVEN, keepFile, moveFiles } from './given-files.ts';
import { GODOT_IMAGE, makeWindowsGame, usesGodot, WINDOWS_BUILDS } from './godot.ts';
import { compareModel, lookAtModel, makeModel, MODEL_GUIDE, modelFile, PICTURES, type Side } from './models.ts';
import { gitHistory, type History } from './history.ts';
import { isInside, type Kit } from './kit.ts';
import { LiveApp } from './live-app.ts';
import { Paces } from './paces.ts';
import {
  hasUnread,
  isReadyForYou,
  nextPiece,
  nextScreens,
  nextSounds,
  stageOf,
  type ArtPiece,
  type Build,
  type Energy,
  type GivenFile,
  type Issue,
  type Message,
  type Project,
  type Proposal,
  type RepoChoice,
  type ScreenPiece,
  type Settings,
  type Snapshot,
  type SoundPiece,
  type Stop,
  type Task,
  type Worker,
} from './project.ts';
import { newProject, setWorker, specFile, stopWorker, upgrade } from './records.ts';
import { SAMPLE_PICTURE, Samples } from './samples.ts';
import { makeSounds, scriptOf, sortFiles, SOUND_GUIDE, soundPath, type SoundFile } from './sounds.ts';
import {
  copyScreens, makePictures, photograph, prepareScreens, printOf, SCREENS, screenAddress, screenPicture, UI_GUIDE,
} from './screens.ts';
import { prepareWorkspace, readSettings, saveSettings } from './settings.ts';
import { OutOfEnergy, Trouble } from './trouble.ts';
import { runWorker, type RunWorker } from './worker.ts';
import { AppDidNotStart, DockerWorkshop, type Place, type Workshop } from './workshop.ts';

const CHECK_ROUNDS = 3;
const RETRY_WITHOUT_RESET_TIME_S = 15 * 60;

/** The request doesn't fit the project's current state. The message is shown to the user. */
export class NotNow extends Error {}
export class NoSuchProject extends Error {}

/** Everything outside the factory that it depends on. */
export type Outside = {
  runWorker: RunWorker;
  workshop: Workshop;
  history: History;
  openBrowser: typeof openAppBrowser;
};

const realOutside = (data: string): Outside => ({
  runWorker,
  workshop: new DockerWorkshop(data),
  history: gitHistory,
  openBrowser: openAppBrowser,
});

type PlannedPiece = Pick<ArtPiece, 'name' | 'title' | 'details'>;
type PlannedSound = PlannedPiece & Pick<SoundPiece, 'kind'>;
/** What is reviewed piece by piece but made together. */
type Made = 'sounds' | 'screens';
type Step = (p: Project, signal: AbortSignal) => Promise<void>;
type Run = { controller: AbortController; done: Promise<void> };

export class Factory {
  readonly #data: string;
  readonly #outside: Outside;
  readonly #db: DatabaseSync;
  readonly #projects = new Map<string, Project>();
  readonly #runs = new Map<string, Run>();
  readonly #timers = new Map<string, NodeJS.Timeout>();
  readonly #desks: Desks;
  readonly #paces: Paces;
  readonly #samples: Samples;
  #settings: Settings;
  #energy: Energy | null = null;
  #change = Promise.withResolvers<void>();

  /** `data` holds the factory's own files. Projects go to the workspace from the settings. */
  constructor(data: string, defaultWorkspace: string, outside: Outside = realOutside(data)) {
    mkdirSync(data, { recursive: true });
    this.#data = data;
    this.#settings = readSettings(data, defaultWorkspace);
    this.#desks = new Desks(this.#settings.workersAtOnce);
    this.#outside = outside;
    this.#db = new DatabaseSync(join(data, 'factory.db'));
    this.#db.exec('create table if not exists project (id text primary key, data text not null)');
    this.#paces = new Paces(this.#db);
    this.#samples = new Samples({
      outside,
      homeOf: this.#filesHome,
      work: (p, brief, signal, kit) => this.#work(p, 'art', 'Making a sample picture', brief, signal, kit),
      finish: (p, say) => this.#finish(p, 'art', say, 'Finished the sample picture'),
      save: (p) => this.#save(p),
    });
    for (const row of this.#db.prepare('select data from project').all()) {
      const p = upgrade(JSON.parse(String(row.data)));
      this.#projects.set(p.id, p);
    }
  }

  // What the interface sees

  snapshot(): Snapshot {
    const projects = [...this.#projects.values()].toSorted((a, b) => b.created - a.created);
    return { projects, energy: this.#energy, settings: this.#settings, canChooseFolder };
  }

  /** Settles the next time anything in the snapshot changes. */
  nextChange() {
    return this.#change.promise;
  }

  // What the user can do

  async changeSettings(settings: Settings) {
    this.#settings = { ...settings, workspace: await prepareWorkspace(settings.workspace) };
    this.#desks.count = settings.workersAtOnce;
    saveSettings(this.#data, this.#settings);
    this.#announce();
  }

  /** Pick up whatever was unfinished when the factory last closed. */
  start() {
    for (const p of this.#projects.values()) {
      if (!p.problem) this.#wake(p);
      else if (p.problem.retryAt) this.#retryAt(p, p.problem.retryAt);
    }
  }

  async stop() {
    for (const timer of this.#timers.values()) clearTimeout(timer);
    for (const { controller } of this.#runs.values()) controller.abort();
    await Promise.all([...this.#runs.values()].map((run) => run.done));
    await this.#samples.stopAll();
    await this.#outside.workshop.close();
    this.#db.close();
  }

  async create(kind: Kind, idea: string, { repo, style }: { repo?: RepoChoice; style?: string } = {}) {
    if (repo) await this.#outside.history.checkRepo(repo);
    const p = newProject(kind, idea, style || null);
    if (repo) p.repo = { ...repo, pushed: false };
    this.#projects.set(p.id, p);
    this.#save(p);
    this.#wake(p);
    return p.id;
  }

  /** Keeps a file for the team. They hear about it in the next message. */
  async addFile(id: string, name: string, bytes: Buffer) {
    const p = this.#find(id);
    const file = await keepFile(this.#filesHome(p), name, bytes, p.files);
    p.files.push(file);
    this.#save(p);
    return file.name;
  }

  /** Makes the sample picture for the meeting, now or once more. */
  async makeSample(id: string) {
    const p = this.#find(id);
    if (p.kind !== 'game' || stageOf(p) !== 'meeting') throw new NotNow('There is nothing to make a sample of now.');
    await this.#samples.start(p);
  }

  samplePicture(id: string) {
    const p = this.#find(id);
    const home = this.#filesHome(p);
    return p.sample?.pictureAt && isInside(home, SAMPLE_PICTURE) ? join(home, SAMPLE_PICTURE) : null;
  }

  givenFile(id: string, name: string) {
    const p = this.#find(id);
    const home = this.#filesHome(p);
    const file = join(home, GIVEN, name);
    return p.files.some((given) => given.name === name) && isInside(home, file) ? file : null;
  }

  send(id: string, text: string, files: string[] = []) {
    const p = this.#find(id);
    p.chat.push(messageOf(p, text, files));
    this.#save(p);
    if (!p.problem) this.#wake(p);
  }

  // In the art room

  /** Tells the artist something about one model. An approved one is open again after that. */
  sendAboutArt(id: string, name: string, text: string, files: string[] = []) {
    const p = this.#find(id);
    const piece = this.#findPiece(p, name);
    piece.chat.push(messageOf(p, text, files));
    if (piece.status === 'approved') piece.status = 'ready';
    delete p.build!.artAlone;
    this.#save(p);
    if (!p.problem) this.#wake(p);
  }

  /** `pictureAt` says which version the user was looking at. */
  approveArt(id: string, name: string, pictureAt: number) {
    const p = this.#find(id);
    const piece = this.#findPiece(p, name);
    if (!isReadyForYou(piece)) throw new NotNow('The artist is still working on it.');
    if (p.build!.models?.find((model) => model.name === name)?.pictureAt !== pictureAt) {
      throw new NotNow('This model just changed. Have another look before you approve it.');
    }
    this.#approvePieces(p, [piece]);
    if (!p.problem) this.#wake(p);
  }

  /** The artist and the UI Designer finish without waiting for the user again. */
  leaveArtToTeam(id: string) {
    const p = this.#find(id);
    const { art = [], screens = [] } = p.build ?? {};
    if ([...art, ...screens].every(({ status }) => status === 'approved')) throw new NotNow('There is no art to finish now.');
    Object.assign(p.build!, { artAlone: true, screensAlone: true });
    this.#approvePieces(p, art.filter(isReadyForYou));
    this.#accept(p, screens.filter(isReadyForYou));
    if (!p.problem) this.#wake(p);
  }

  #findPiece({ build }: Project, name: string) {
    const piece = build?.art?.find((one) => one.name === name);
    if (!piece) throw new NotNow('That model isn’t in the art room.');
    return piece;
  }

  #approvePieces(p: Project, pieces: ArtPiece[]) {
    for (const piece of pieces) {
      piece.status = 'approved';
      piece.approvedAt = this.#pictureTime(p, piece.name);
    }
    if (pieces.length > 0) this.#testAgain(p);
    this.#save(p);
  }

  /** A model or sound that changes in a finished game means the game must be tested and built again. */
  #testAgain(p: Project) {
    if (!p.build!.tested) return;
    Object.assign(p.build!, { tested: false, reviewed: false, issues: [], round: 1 });
    p.shipped = false;
    if (p.repo) p.repo.pushed = false;
  }

  // Sounds and screens

  /** Tells the designer something about one sound or screen. An approved one is open again after that. */
  sendAbout(id: string, what: Made, name: string, text: string, files: string[] = []) {
    const p = this.#find(id);
    const piece = this.#findMade(p, what, name);
    piece.chat.push(messageOf(p, text, files));
    if (piece.status === 'approved') piece.status = 'ready';
    delete p.build![`${what}Alone`];
    this.#save(p);
    if (!p.problem) this.#wake(p);
  }

  /** `madeAt` says which version the user knows. Either all of them are approved, or none. */
  approveMade(id: string, what: Made, known: { name: string; madeAt: number }[]) {
    const p = this.#find(id);
    const pieces = known.map(({ name, madeAt }) => {
      const piece = this.#findMade(p, what, name);
      if (!isReadyForYou(piece)) throw new NotNow('The team is still working on it.');
      if (piece.madeAt !== madeAt) throw new NotNow(`“${piece.title}” just changed. Check it again before you approve it.`);
      return piece;
    });
    this.#accept(p, pieces);
    if (!p.problem) this.#wake(p);
  }

  leaveSoundsToTeam(id: string) {
    const p = this.#find(id);
    const { build } = p;
    if (!build?.sounds?.some(({ status }) => status !== 'approved')) throw new NotNow('There are no sounds to finish now.');
    build.soundsAlone = true;
    this.#accept(p, build.sounds.filter(isReadyForYou));
    if (!p.problem) this.#wake(p);
  }

  soundFile(id: string, name: string, version: number) {
    const { folder, build } = this.#find(id);
    const file = build?.sounds?.find((piece) => piece.name === name)?.files[version];
    if (!file || !isInside(folder!, soundPath(file))) return null;
    return join(folder!, soundPath(file));
  }

  screenPicture(id: string, name: string) {
    const { folder, build } = this.#find(id);
    if (!build?.screens?.some((piece) => piece.name === name && piece.madeAt)) return null;
    return isInside(folder!, screenPicture(name)) ? join(folder!, screenPicture(name)) : null;
  }

  /** The address where a screen can be tried. */
  async openScreen(id: string, name: string) {
    const p = this.#find(id);
    if (!this.#findMade(p, 'screens', name).madeAt) throw new NotNow('This screen isn’t ready yet.');
    try {
      return (await this.#outside.workshop.open(screensPlaceOf(p))) + screenAddress(name);
    } catch (error) {
      if (!(error instanceof AppDidNotStart)) throw error;
      throw new Trouble('The screen didn’t open. Tell the UI Designer in the art room.');
    }
  }

  #findMade({ build }: Project, what: Made, name: string): SoundPiece | ScreenPiece {
    const piece = build?.[what]?.find((one) => one.name === name);
    if (!piece) throw new NotNow('That isn’t there anymore.');
    return piece;
  }

  #accept(p: Project, pieces: (SoundPiece | ScreenPiece)[]) {
    for (const piece of pieces) {
      piece.status = 'approved';
      piece.approvedAt = piece.madeAt!;
    }
    if (pieces.length > 0) this.#testAgain(p);
    this.#save(p);
  }

  /** Approves whatever the team is showing: first the spec, later the app. */
  async approve(id: string, version: number) {
    const p = this.#find(id);
    const stage = stageOf(p);
    if ((stage !== 'meeting' && stage !== 'demo') || hasUnread(p)) {
      throw new NotNow('The team is still working on it.');
    }
    if (version !== p.version) {
      throw new NotNow('The spec just changed. Have another look before you approve it.');
    }
    await this.#samples.stop(p);
    if (stage === 'meeting') await this.#saveSpec(p);
    else p.shipped = true;
    this.#save(p);
    this.#wake(p);
  }

  /** Sends the approved app to GitHub, now or as soon as it is approved. */
  async connectRepo(id: string, repo: RepoChoice) {
    const p = this.#find(id);
    await this.#outside.history.checkRepo(repo);
    p.repo = { ...repo, pushed: false };
    this.#save(p);
    this.#wake(p);
  }

  /** The address of the running app. */
  async openApp(id: string) {
    const p = this.#find(id);
    const stage = stageOf(p);
    if (stage !== 'demo' && stage !== 'done') throw new NotNow('The app isn’t ready yet.');
    try {
      return await this.#outside.workshop.open(placeOf(p));
    } catch (error) {
      if (!(error instanceof AppDidNotStart)) throw error;
      throw new Trouble('The app didn’t start. Tell the team in the meeting room.');
    }
  }

  /** Where the finished Windows game is, to show it to the user. */
  windowsGameFile(id: string) {
    const { folder, build } = this.#find(id);
    const file = build?.windowsGame && join(folder!, WINDOWS_BUILDS, build.windowsGame);
    if (!file || !isInside(folder!, file) || !existsSync(file)) {
      throw new NotNow('There is no Windows game yet.');
    }
    return file;
  }

  githubAccounts() {
    return this.#outside.history.accounts();
  }

  modelPicture(id: string, name: string, side: Side = 'corner') {
    const { folder, build } = this.#find(id);
    if (!build?.models?.some((model) => model.name === name)) return null;
    const file = join(folder!, PICTURES[side](name));
    return isInside(folder!, file) ? file : null;
  }

  /** The model itself, to turn it around in the art room. */
  modelFile(id: string, name: string) {
    const { folder, build } = this.#find(id);
    if (!build?.models?.some((model) => model.name === name)) return null;
    const file = join(folder!, modelFile(name));
    return isInside(folder!, file) ? file : null;
  }

  pictureFile(id: string) {
    return join(this.#data, '.pictures', `${this.#find(id).id}.jpg`);
  }

  retry(id: string) {
    const p = this.#find(id);
    if (!p.problem) return;
    clearTimeout(this.#timers.get(id));
    p.problem = null;
    for (const role of CREWS[p.kind].roles) {
      if (p.workers[role].status === 'stuck') setWorker(p, role, 'idle', 'About to try again');
    }
    this.#save(p);
    this.#wake(p);
  }

  /** Forget the project. Files already saved in its folder stay on the PC. */
  async delete(id: string) {
    const p = this.#find(id);
    this.#projects.delete(id);
    clearTimeout(this.#timers.get(id));
    const run = this.#runs.get(id);
    run?.controller.abort();
    await run?.done;
    await this.#samples.stop(p);
    await this.#outside.workshop.remove(id);
    await this.#outside.workshop.remove(`${id}-${SCREENS}`);
    await rm(join(this.#data, '.pictures', `${id}.jpg`), { force: true });
    await rm(this.#waitingFiles(id), { recursive: true, force: true });
    this.#db.prepare('delete from project where id = ?').run(id);
    this.#announce();
  }

  // How work moves along

  #wake(p: Project) {
    if (this.#runs.has(p.id)) return;
    const controller = new AbortController();
    const done = this.#advance(p, controller.signal).finally(() => {
      this.#runs.delete(p.id);
      const somethingNew = !p.problem && this.#nextSteps(p).length > 0;
      if (controller.signal.aborted) return;
      if (somethingNew) this.#wake(p);
      else this.#offerSample(p);
    });
    this.#runs.set(p.id, { controller, done });
  }

  /** Specs from before the crew talked about styles don't get one by themselves. */
  #offerSample(p: Project) {
    const isNew = p.kind === 'game' && stageOf(p) === 'meeting' && p.proposal!.style && !p.sample;
    if (isNew && !p.problem && this.#settings.samples) void this.#samples.start(p);
  }

  async #advance(p: Project, signal: AbortSignal) {
    for (let steps = this.#nextSteps(p); steps.length > 0; steps = this.#nextSteps(p)) {
      // oxlint-disable-next-line no-await-in-loop -- each round needs the previous round's answers
      const results = await Promise.allSettled(steps.map((step) => step(p, signal)));
      if (signal.aborted) return;
      const failure = results.find((r) => r.status === 'rejected');
      if (failure) return this.#pause(p, failure.reason);
    }
  }

  #nextSteps(p: Project): Step[] {
    switch (stageOf(p)) {
      case 'research':
        return [this.#research];
      case 'spec':
        return [this.#writeSpec];
      case 'plan':
        return [
          ...(p.proposal!.stack.length > 0 ? [] : [this.#planBuild]),
          ...(p.proposal!.screens.length > 0 ? [] : [this.#sketchDesign]),
        ];
      case 'stack': {
        const silent = CREWS[p.kind].advisers.filter((id) => p.opinions[id] === undefined);
        return silent.length > 0 ? silent.map((id) => this.#askAboutStack(id)) : [this.#settleStack];
      }
      case 'meeting':
        return hasUnread(p) ? [this.#reply] : [];
      case 'split':
        return [this.#splitWork];
      case 'art':
        return this.#roomJobs(p).some((next) => next()) ? [this.#workInRooms] : [];
      case 'build':
        return [this.#buildNext];
      case 'check':
        return [...(p.build!.tested ? [] : [this.#test]), ...(p.build!.reviewed ? [] : [this.#review])];
      case 'demo':
        return hasUnread(p) ? [this.#replyAtDemo] : [];
      case 'done':
        if (hasUnread(p)) return [this.#replyAtDemo];
        return p.repo && !p.repo.pushed ? [this.#push] : [];
    }
  }

  readonly #research: Step = async (p, signal) => {
    const answer = await this.#work(p, 'research', 'Looking into your idea', BRIEFS[p.kind].research, signal);
    p.name = answer.name;
    p.findings = answer.findings;
    this.#finish(p, 'research', answer.say, 'Shared the research');
  };

  readonly #writeSpec: Step = async (p, signal) => {
    const { say, ...spec } = await this.#work(p, 'pm', 'Writing the spec', BRIEFS[p.kind].spec, signal, this.#filesKit(p));
    p.proposal = { ...spec, play: [], screens: [], look: [], style: null, stack: [], build: [] };
    p.version = 1;
    this.#finish(p, 'pm', say, 'Finished the spec');
  };

  readonly #planBuild: Step = async (p, signal) => {
    const answer = await this.#work(p, 'cto', 'Planning how to build it', BRIEFS[p.kind].buildPlan, signal);
    Object.assign(p.proposal!, { stack: answer.stack, build: answer.build });
    this.#finish(p, 'cto', answer.say, 'Proposed a stack');
  };

  readonly #askAboutStack =
    (id: DeveloperId): Step =>
    async (p, signal) => {
      const answer = await this.#work(p, id, 'Thinking about the stack', BRIEFS[p.kind].opinion, signal);
      p.opinions[id] = answer.agree;
      p.stackSettled = CREWS[p.kind].advisers.every((other) => p.opinions[other]);
      this.#finish(p, id, answer.say, answer.agree ? 'Agreed with the stack' : 'Suggested another stack');
    };

  readonly #settleStack: Step = async (p, signal) => {
    const answer = await this.#work(p, 'cto', 'Deciding on the stack', BRIEFS[p.kind].settleStack, signal);
    Object.assign(p.proposal!, { stack: answer.stack, build: answer.build });
    p.stackSettled = true;
    this.#finish(p, 'cto', answer.say, 'Decided on the stack');
  };

  readonly #sketchDesign: Step = async (p, signal) => {
    const { designer } = CREWS[p.kind];
    const { design } = BRIEFS[p.kind];
    const kit = this.#filesKit(p);
    const { say, ...decisions } = await this.#work(p, designer, 'Sketching the design', design, signal, kit);
    Object.assign(p.proposal!, decisions);
    this.#finish(p, designer, say, 'Finished the design');
  };

  readonly #reply: Step = async (p, signal) => {
    const read = p.chat.length;
    const answer = await this.#work(p, 'pm', 'Answering you', BRIEFS[p.kind].reply, signal, this.#filesKit(p));
    const proposal: Proposal = Object.assign({ ...p.proposal! }, answer.proposal);
    if (!isDeepStrictEqual(proposal, p.proposal)) {
      p.proposal = proposal;
      p.version++;
    }
    p.answered = read;
    this.#finish(p, 'pm', answer.reply, 'Answered you');
    if (answer.newSample && p.sample) await this.#samples.start(p);
  };

  readonly #splitWork: Step = async (p, signal) => {
    const answer = await this.#work(p, 'cto', 'Splitting up the work', BRIEFS[p.kind].splitWork, signal);
    // Models can only be made in the Godot image, so an agreed Godot game always gets that one.
    const image = usesGodot(p.proposal!) ? GODOT_IMAGE : answer.image;
    setWorker(p, 'cto', 'working', `Getting ${image} ready`);
    this.#save(p);
    await this.#outside.workshop.prepare(image);
    p.build = {
      image,
      tasks: answer.tasks.map((task) => ({ ...task, kind: 'feat', done: false })),
      round: 1,
      tested: false,
      reviewed: false,
      issues: [],
      pictureAt: null,
      ...(image === GODOT_IMAGE && {
        art: artPieces((answer.models as PlannedPiece[] | undefined) ?? []),
        sounds: madePieces((answer.sounds as PlannedSound[] | undefined) ?? []).map((sound) => ({ ...sound, files: [] })),
        screens: madePieces((answer.screens as PlannedPiece[] | undefined) ?? []),
      }),
    };
    this.#finish(p, 'cto', answer.say, 'Handed out the work');
  };

  /** What the artist, the UI Designer and the Sound Designer would each do next. */
  readonly #roomJobs = (p: Project): (() => Step | null)[] => [
    () => {
      const piece = nextPiece(p.build!);
      return piece && this.#makePiece(piece);
    },
    () => {
      const due = nextScreens(p.build!);
      return due.length > 0 ? this.#makeScreens(due) : null;
    },
    () => {
      const due = nextSounds(p.build!);
      return due.length > 0 ? this.#makeSoundsNow(due) : null;
    },
  ];

  /** They work side by side, and nobody waits for the others to hear from the user. */
  readonly #workInRooms: Step = async (p, signal) => {
    const nextJobs = this.#roomJobs(p);
    let busy = 0;
    let failed = false;
    /* oxlint-disable no-await-in-loop -- each of them does one job after the other */
    const workOn = async (nextJob: () => Step | null) => {
      while (!failed) {
        const job = nextJob();
        if (job) {
          busy++;
          try {
            await job(p, signal);
          } catch (error) {
            failed = true;
            throw error;
          } finally {
            busy--;
            this.#announce();
          }
        } else if (busy === 0 && nextJobs.every((next) => !next())) return;
        else await this.nextChange();
      }
    };
    /* oxlint-enable no-await-in-loop */
    const results = await Promise.allSettled(nextJobs.map(workOn));
    const failure = results.find((result) => result.status === 'rejected');
    if (failure) throw failure.reason;
  };

  /** The Sound Designer makes all sounds that are due, or answers the user about them. */
  readonly #makeSoundsNow =
    (due: SoundPiece[]): Step =>
    async (p, signal) => {
      const read = due.map(({ chat }) => chat.length);
      const isNew = due.every(({ status }) => status === 'waiting');
      const script = scriptOf(due[0]!);
      for (const piece of due) piece.making = true;
      try {
        const run: NonNullable<Kit['run']> = (command) => this.#outside.workshop.run(placeOf(p), command, signal);
        const kit = this.#soundKit(p, { ...this.#readingKit(p), canEdit: true, run });
        const { sounds } = kit;
        kit.sounds = async (wanted) => {
          if (wanted !== script) return { text: `Work only on "${script}" now.`, picture: null, files: [] };
          const made = await sounds!(script);
          const missing = due.filter(({ files }) => files.length === 0).map(({ name }) => name);
          if (missing.length === 0) return made;
          return { ...made, text: `${made.text}\nStill missing: ${missing.join(', ')}. Use exactly these names for the effects, songs or files.` };
        };
        const { task, ...rest } = BRIEFS.game.sounds;
        const brief = { ...rest, task: [task, soundsTask(due), SOUND_GUIDE].join('\n\n'), isHard: true };
        const doing = isNew ? `Making the ${script === 'music' ? 'music' : 'sound effects'}` : 'Answering you about the sounds';
        const { answers } = await this.#work(p, 'sound', doing, brief, signal, kit);
        const missing = due.find(({ files }) => files.length === 0);
        if (missing) throw new Trouble(`I didn’t get “${missing.title}” done. Try again.`);
        await this.#outside.history.save(p.folder!, `feat: ${isNew ? 'add' : 'change'} the ${script}`);
        this.#handOver(p, 'sounds', due, read, answers);
        this.#finish(p, 'sound', null, `Finished the ${script === 'music' ? 'music' : 'sound effects'}`);
      } finally {
        for (const piece of due) piece.making = false;
        this.#save(p);
      }
    };

  /** Ends a job about several pieces: each gets its answer, and waits for the user unless nothing changed. */
  #handOver(p: Project, what: Made, due: (SoundPiece | ScreenPiece)[], read: number[], answers: { name: string; say: string }[]) {
    for (const [i, piece] of due.entries()) {
      piece.answered = read[i]!;
      piece.making = false;
      // An answer without a change leaves an approved piece approved.
      piece.status = piece.approvedAt === piece.madeAt ? 'approved' : 'ready';
      const say = answers.find(({ name }) => name === piece.name)?.say;
      if (say) piece.chat.push({ who: what === 'sounds' ? 'sound' : 'design', text: say });
    }
    if (p.build![`${what}Alone`]) this.#accept(p, due.filter(isReadyForYou));
  }

  /** A new print means the piece really changed. Then the user must approve it again. */
  #notePrint(p: Project, what: Made, piece: SoundPiece | ScreenPiece, print: string) {
    if (print === piece.print) return;
    Object.assign(piece, { print, madeAt: Date.now() });
    if (piece.status === 'approved' && !p.build![`${what}Alone`]) piece.status = 'ready';
  }

  /** The UI Designer makes all screens that are due, or answers the user about them. */
  readonly #makeScreens =
    (due: ScreenPiece[]): Step =>
    async (p, signal) => {
      const read = due.map(({ chat }) => chat.length);
      const isNew = due.every(({ status }) => status === 'waiting');
      for (const piece of due) piece.making = true;
      const place = screensPlaceOf(p);
      const app = this.#screensApp(p);
      try {
        setWorker(p, 'design', 'working', 'Getting the paint ready');
        this.#save(p);
        const run: NonNullable<Kit['run']> = (command) => this.#outside.workshop.run(place, command, signal);
        const { ok, output } = await prepareScreens(p.folder!, p.build!.models?.map(({ name }) => name) ?? [], run);
        if (!ok && isNew) throw new Trouble(`The screens couldn’t be set up. Try again. (${output})`);
        const { task, ...rest } = BRIEFS.game.screens;
        const brief = { ...rest, task: [task, screensTask(due), UI_GUIDE].join('\n\n'), isHard: true };
        const doing = isNew ? 'Designing the screens' : 'Answering you about the screens';
        const kit: Kit = { folder: place.folder, canEdit: true, run, app, pictures: (name) => makePictures(place.folder, name, run) };
        const { answers } = await this.#work(p, 'design', doing, brief, signal, kit);
        await this.#checkScreens(p, app);
        await copyScreens(p.folder!, 'game');
        await this.#outside.history.save(p.folder!, `feat: ${isNew ? 'add' : 'change'} the screens`);
        this.#handOver(p, 'screens', due, read, answers);
        this.#finish(p, 'design', null, 'Finished the screens');
      } finally {
        for (const piece of due) piece.making = false;
        await app.close();
        this.#save(p);
      }
    };

  readonly #screensApp = (p: Project) =>
    new LiveApp({
      start: () => this.#outside.workshop.start(screensPlaceOf(p)),
      openBrowser: (address) => this.#outside.openBrowser(address, { frozen: true }),
      // Only the finished game represents the project.
      onCover: () => {},
    });

  /** Takes new pictures of all screens, because one change can show on several, or break one. */
  async #checkScreens(p: Project, app: LiveApp) {
    const screens = p.build!.screens ?? [];
    const opened = await photograph(p.folder!, screens.map(({ name }) => name), app);
    const broken = screens.find(({ name }) => !opened.has(name));
    if (broken) throw new Trouble(`I didn’t get the screen “${broken.title}” to open. Try again.`);
    const prints = await Promise.all(screens.map(({ name }) => printOf(p.folder!, name)));
    for (const [i, piece] of screens.entries()) this.#notePrint(p, 'screens', piece, prints[i]!);
    this.#save(p);
  }

  #soundKit(p: Project, kit: Kit): Kit {
    return {
      ...kit,
      sounds: async (name) => {
        const made = await makeSounds(p.folder!, name, kit.run!);
        await this.#keepSounds(p, made.files);
        return made;
      },
    };
  }

  /** Notes which sounds really changed. One script makes many, and most of them stay as they were. */
  async #keepSounds(p: Project, made: SoundFile[]) {
    const sounds = p.build!.sounds ?? [];
    const sorted = sortFiles(sounds.map(({ name }) => name), made);
    for (const piece of sounds) {
      const files = sorted.get(piece.name);
      if (!files) continue;
      const print = createHash('sha256');
      // oxlint-disable-next-line no-await-in-loop -- in the order of the files
      for (const file of files) print.update(await readFile(join(p.folder!, soundPath(file))).catch(() => file));
      piece.files = files;
      this.#notePrint(p, 'sounds', piece, print.digest('hex'));
    }
    this.#save(p);
  }

  /** The artist makes one model, or answers the user about it. */
  readonly #makePiece =
    (piece: ArtPiece): Step =>
    async (p, signal) => {
      const read = piece.chat.length;
      const isNew = piece.status === 'waiting';
      const { name, title } = piece;
      const before = this.#pictureTime(p, name);
      piece.making = true;
      try {
        const run: NonNullable<Kit['run']> = (script) => this.#outside.workshop.run(placeOf(p), script, signal);
        const kit = this.#artistKit(p, { ...this.#readingKit(p), canEdit: true, run });
        const { model } = kit;
        kit.model = async (wanted) =>
          wanted === name ? model!(name) : { text: `Make only "${name}" now.`, sheet: null, model: null };
        const { task, ...rest } = BRIEFS.game.model;
        const brief = { ...rest, task: [task, pieceTask(piece), MODEL_GUIDE].join('\n\n'), isHard: true };
        const doing = isNew ? `Making the model: ${title}` : `Answering you about: ${title}`;
        const { say } = await this.#work(p, 'art', doing, brief, signal, kit);
        const after = this.#pictureTime(p, name);
        if (!after) throw new Trouble(`I didn’t get a model of “${title}” done. Try again.`);
        if (after !== before) {
          await this.#outside.history.save(p.folder!, `feat: ${isNew ? 'add' : 'change'} the ${name} model`);
        }
        piece.answered = read;
        piece.making = false;
        piece.status = 'ready';
        // An answer without a change leaves an approved model approved.
        if (piece.approvedAt === after) piece.status = 'approved';
        else if (p.build!.artAlone) this.#approvePieces(p, [piece]);
        this.#finish(p, 'art', say, `Finished the model: ${title}`, piece.chat);
      } finally {
        piece.making = false;
        this.#save(p);
      }
    };

  readonly #pictureTime = ({ build }: Project, name: string) =>
    build!.models?.find((model) => model.name === name)?.pictureAt;

  readonly #buildNext: Step = async (p, signal) => {
    const task = p.build!.tasks.find((t) => !t.done)!;
    const doing = task.kind === 'fix' ? `Fixing: ${task.title}` : `Building: ${task.title}`;
    const app = this.#liveApp(p);
    try {
      const isGodot = p.build!.image === GODOT_IMAGE;
      const makesModels = isGodot && task.owner === 'art';
      const makesSounds = isGodot && task.owner === 'sound';
      const usual: Kit = { ...this.#usingKit(p, app, signal), canEdit: true };
      const makesScreens = isGodot && task.owner === 'design';
      const kit = makesModels ? this.#artistKit(p, usual) : makesSounds ? this.#soundKit(p, usual) : usual;
      if (makesScreens) kit.pictures = (name) => makePictures(p.folder!, name, kit.run!);
      const guides = [...(makesModels ? [MODEL_GUIDE] : []), ...(makesSounds ? [SOUND_GUIDE] : []), ...(makesScreens ? [UI_GUIDE] : [])];
      const brief = forTask(p.kind, task, guides.join('\n\n'));
      const answer = await this.#work(p, task.owner, doing, brief, signal, kit);
      p.build!.models = p.build!.models?.filter(({ name }) => existsSync(join(p.folder!, modelFile(name))));
      if (makesScreens && p.build!.screens?.length) await this.#showNewScreens(p);
      await this.#outside.history.save(p.folder!, `${task.kind}: ${task.title}`);
      task.done = true;
      this.#finish(p, task.owner, answer.say, `Finished: ${task.title}`);
    } finally {
      await app.close();
    }
  };

  /** Screens that changed during the build go back to the art room. */
  async #showNewScreens(p: Project) {
    await copyScreens(p.folder!, 'project');
    const app = this.#screensApp(p);
    try {
      await this.#checkScreens(p, app);
    } finally {
      await app.close();
    }
  }

  #artistKit(p: Project, kit: Kit): Kit {
    const run = kit.run!;
    const givenOf = (wanted: GivenFile['kind']) => p.files.filter(({ kind }) => kind === wanted).map(({ name }) => name);
    const [given, pictures] = [givenOf('model'), givenOf('picture')];
    return {
      ...kit,
      model: (name) => this.#makeModel(p, name, run),
      ...(pictures.length > 0 && {
        compare: async (comparison) => {
          const made = await compareModel(p.folder!, comparison, pictures, run);
          const model = p.build!.models?.find(({ name }) => name === comparison.name);
          if (made.sheet && model) model.isCompared = true;
          this.#save(p);
          return made;
        },
      }),
      ...(given.length > 0 && { look: (name) => lookAtModel(p.folder!, given, name, run) }),
    };
  }

  async #makeModel(p: Project, name: string, run: NonNullable<Kit['run']>) {
    const made = await makeModel(p.folder!, name, run);
    if (made.model) {
      const others = p.build!.models?.filter((model) => model.name !== name) ?? [];
      p.build!.models = [...others, made.model];
      const piece = p.build!.art?.find((one) => one.name === name);
      // Whatever the user approved needs their approval again once it looks different.
      if (piece?.status === 'approved' && !p.build!.artAlone) piece.status = 'ready';
      this.#save(p);
    }
    return made;
  }

  readonly #test: Step = async (p, signal) => {
    setWorker(p, 'test', 'working', 'Starting the app');
    this.#save(p);
    const app = this.#liveApp(p);
    try {
      // The first screen represents the project until the tester picks a better picture.
      await app.visit({ path: '/', cover: true });
      const kit = this.#usingKit(p, app, signal);
      const answer = await this.#work(p, 'test', 'Trying the app', BRIEFS[p.kind].test, signal, kit);
      const issues = [...answer.issues, ...(await this.#makeWindowsGame(p, signal))];
      p.build!.tested = true;
      this.#report(p, 'test', issues, answer.say);
    } catch (error) {
      if (!(error instanceof AppDidNotStart)) throw error;
      const issue: Issue = { title: 'app does not start', details: error.message, owner: CREWS[p.kind].lead };
      p.build!.tested = true;
      this.#report(p, 'test', [issue], 'The app didn’t start, so I sent it back.');
    } finally {
      await app.close();
    }
  };

  /** Problems building it go to the developers like any other. */
  async #makeWindowsGame(p: Project, signal: AbortSignal): Promise<Issue[]> {
    if (p.build!.image !== GODOT_IMAGE) return [];
    const file = `${basename(p.folder!)}.exe`;
    const { ok, output } = await this.#outside.workshop.run(placeOf(p), makeWindowsGame(file), signal);
    if (ok) p.build!.windowsGame = file;
    const issue = { title: 'windows game does not build', details: output, owner: CREWS[p.kind].lead };
    return ok ? [] : [issue];
  }

  readonly #review: Step = async (p, signal) => {
    const kit = this.#readingKit(p);
    const answer = await this.#work(p, 'review', 'Reading the code', BRIEFS[p.kind].review, signal, kit);
    p.build!.reviewed = true;
    this.#report(p, 'review', answer.issues, answer.say);
  };

  readonly #replyAtDemo: Step = async (p, signal) => {
    const read = p.chat.length;
    const kit = this.#readingKit(p);
    const answer = await this.#work(p, 'cto', 'Answering you', BRIEFS[p.kind].demoReply, signal, kit);
    if (answer.tasks.length > 0) {
      sendBack(p.build!, answer.tasks, 'feat');
      p.build!.round = 1;
      p.shipped = false;
      if (p.repo) p.repo.pushed = false;
    }
    p.answered = read;
    this.#finish(p, 'cto', answer.reply, 'Answered you');
  };

  readonly #push: Step = async (p) => {
    await this.#outside.history.push(p.folder!, p.repo!);
    p.repo!.pushed = true;
    this.#save(p);
  };

  /** Once both checks are in, problems go back to the developers, or to the user after enough rounds. */
  #report(p: Project, who: RoleId, issues: Issue[], say: string) {
    const build = p.build!;
    build.issues.push(...issues);
    if (build.tested && build.reviewed && build.issues.length > 0 && build.round < CHECK_ROUNDS) {
      sendBack(build, onePerDeveloper(p.kind, build.issues), 'fix');
      build.round++;
    }
    this.#finish(p, who, say, issues.length > 0 ? 'Found something to fix' : 'Found nothing to fix');
  }

  readonly #waitingFiles = (id: string) => join(this.#data, '.files', id);

  readonly #filesHome = ({ id, folder }: Project) => folder ?? this.#waitingFiles(id);

  /** Lets people who only talk see the files the user gave, and the sample. */
  readonly #filesKit = (p: Project): Kit | undefined =>
    p.files.length > 0 || p.sample?.pictureAt ? { folder: this.#filesHome(p) } : undefined;

  readonly #readingKit = (p: Project): Kit => ({ folder: p.folder! });

  readonly #usingKit = (p: Project, app: LiveApp, signal: AbortSignal): Kit => ({
    ...this.#readingKit(p),
    run: (script) => this.#outside.workshop.run(placeOf(p), script, signal),
    app,
  });

  readonly #liveApp = (p: Project) =>
    new LiveApp({
      start: () => this.#outside.workshop.start(placeOf(p)),
      openBrowser: (address) => this.#outside.openBrowser(address, { frozen: p.kind === 'game' }),
      onCover: (picture) => this.#savePicture(p, picture),
    });

  #savePicture(p: Project, picture: Buffer) {
    mkdirSync(join(this.#data, '.pictures'), { recursive: true });
    writeFileSync(this.pictureFile(p.id), picture);
    p.build!.pictureAt = Date.now();
    this.#save(p);
  }

  async #saveSpec(p: Project) {
    p.folder ??= this.#newFolder(await prepareWorkspace(this.#settings.workspace), p.name);
    mkdirSync(p.folder, { recursive: true });
    await moveFiles(this.#waitingFiles(p.id), p.folder);
    writeFileSync(join(p.folder, 'SPEC.md'), specFile(p));
    await this.#outside.history.begin(p.folder);
    await this.#outside.history.save(p.folder, 'docs: add the approved spec');
    p.approved = true;
  }

  async #work<Answer>(
    p: Project,
    role: RoleId,
    doing: string,
    { name, task, answer, limits, isHard }: Brief<Answer>,
    signal: AbortSignal,
    kit?: Kit,
  ) {
    const show = (status: Worker['status'], text: string) => {
      setWorker(p, role, status, text);
      this.#save(p);
    };
    const work = async () => {
      signal.throwIfAborted();
      const effort = this.#settings.effort[role];
      setWorker(p, role, 'working', doing);
      p.workers[role].pace = this.#paces.start({ kind: p.kind, role, name, effort });
      this.#save(p);
      try {
        return await this.#outside.runWorker({
          role,
          prompt: writePrompt(p, task),
          answer,
          cwd: this.#data,
          effort,
          limits,
          isHard,
          kit,
          signal,
          onActivity: (text) => show('working', text),
          onEnergy: (energy) => {
            this.#energy = energy;
            this.#announce();
          },
        });
      } catch (error) {
        // The rest of the project goes on without a sample.
        if (!signal.aborted && name !== 'sample') {
          stopWorker(p, role, stopOf(error));
          this.#save(p);
        }
        throw error;
      }
    };
    return this.#desks.use(work, () => show('idle', 'Waiting for a colleague to finish'));
  }

  #finish(p: Project, role: RoleId, say: string | null, done: string, chat = p.chat) {
    const { pace } = p.workers[role];
    if (pace) this.#paces.finish(p.kind, role, pace);
    setWorker(p, role, 'done', done);
    if (say) chat.push({ who: role, text: say });
    this.#save(p);
  }

  #pause(p: Project, error: unknown) {
    const { roles } = CREWS[p.kind];
    // Some work, such as getting Docker ready, happens outside a worker's own job.
    for (const id of roles) {
      const isSampling = id === 'art' && p.sample?.status === 'working';
      if (p.workers[id].status === 'working' && !isSampling) stopWorker(p, id, stopOf(error));
    }
    const stopped = roles.filter((id) => p.workers[id].stop);
    // Something the user must solve matters more than a limit that ends by itself.
    const who = stopped.find((id) => !p.workers[id].stop!.retryAt) ?? stopped[0] ?? null;
    const stop = who ? p.workers[who].stop! : stopOf(error);
    p.problem = { ...stop, who };
    if (stop.retryAt) this.#retryAt(p, stop.retryAt);
    this.#save(p);
  }

  #retryAt(p: Project, seconds: number) {
    const delay = Math.max(0, seconds * 1000 - Date.now());
    this.#timers.set(p.id, setTimeout(() => this.retry(p.id), delay));
  }

  // Keeping and sharing state

  #find(id: string) {
    const p = this.#projects.get(id);
    if (!p) throw new NoSuchProject('That project no longer exists.');
    return p;
  }

  #save(p: Project) {
    if (!this.#projects.has(p.id)) return;
    this.#db
      .prepare('insert or replace into project values (?, ?)')
      .run(p.id, JSON.stringify(p));
    this.#announce();
  }

  #announce() {
    this.#change.resolve();
    this.#change = Promise.withResolvers();
  }

  #newFolder(workspace: string, name: string) {
    const slug = name.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-').replaceAll(/^-|-$/g, '') || 'project';
    let folder = join(workspace, slug);
    for (let n = 2; existsSync(folder); n++) folder = join(workspace, `${slug}-${n}`);
    return folder;
  }
}

function messageOf(p: Project, text: string, files: string[]): Message {
  const known = files.filter((name) => p.files.some((file) => file.name === name));
  return { who: 'you', text, ...(known.length > 0 && { files: known }) };
}

/** Two models can't share a file, so a repeated name counts once. */
const artPieces = (models: PlannedPiece[]): ArtPiece[] =>
  models
    .filter(({ name }, i) => models.findIndex((other) => other.name === name) === i)
    .map((model) => ({ ...model, status: 'waiting', making: false, chat: [], answered: 0 }));

const madePieces = <Planned extends PlannedPiece>(pieces: Planned[]) =>
  pieces
    .filter(({ name }, i) => pieces.findIndex((other) => other.name === name) === i)
    .map((piece) => ({ ...piece, status: 'waiting' as const, making: false, print: '', madeAt: null, chat: [], answered: 0 }));

/** The screens run beside the game, so nobody restarts what somebody else is using. */
const screensPlaceOf = ({ id, folder, build }: Project): Place => ({
  id: `${id}-${SCREENS}`,
  folder: join(folder!, SCREENS),
  image: build!.image,
});

const placeOf = ({ id, folder, build }: Project): Place => ({
  id,
  folder: folder!,
  image: build!.image,
});

function forTask(kind: Kind, { kind: change, title, details }: Task, guide: string): Brief<{ say: string }> {
  const { task, answer } = BRIEFS[kind].buildTask;
  return { name: change === 'fix' ? 'fix' : 'build', task: `${title}\n${details}\n\n${task}\n\n${guide}`, answer };
}

/** One job with several fixes costs far less of the Claude plan than several jobs. */
const onePerDeveloper = (kind: Kind, issues: Issue[]) =>
  CREWS[kind].developers.flatMap((owner) => {
    const theirs = issues.filter((issue) => issue.owner === owner);
    if (theirs.length === 0) return [];
    const title = theirs.map((issue) => issue.title).join(', ');
    const details = theirs.map((issue) => `- ${issue.title}: ${issue.details}`).join('\n');
    return [{ owner, title, details }];
  });

function sendBack(build: Build, issues: Issue[], kind: Task['kind']) {
  build.tasks.push(...issues.map((issue) => ({ ...issue, kind, done: false })));
  build.issues = [];
  build.tested = false;
  build.reviewed = false;
}

function stopOf(error: unknown): Stop {
  if (error instanceof OutOfEnergy) {
    const retryAt = error.resetsAt ?? Date.now() / 1000 + RETRY_WITHOUT_RESET_TIME_S;
    return { reason: error.reason, message: error.message, retryAt };
  }
  if (error instanceof Trouble) return { reason: error.reason, message: error.message, retryAt: null };
  return { reason: 'other', message: `Something broke in the factory. (${error})`, retryAt: null };
}
