import { useEffect, useState } from 'react';
import type { Kind } from '../../server/crews.ts';
import type { Model, Project, RepoChoice, ScreenPiece, Settings, Snapshot, SoundPiece } from '../../server/project.ts';

/** The live state of the factory. `snapshot` is null until the first update arrives. */
export function useFactory() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const events = new EventSource('/api/events');
    events.addEventListener('open', () => setOnline(true));
    events.addEventListener('error', () => setOnline(false));
    events.addEventListener('message', (e) => setSnapshot(JSON.parse(e.data) as Snapshot));
    return () => events.close();
  }, []);
  return { snapshot, online };
}

async function ask(method: 'POST' | 'PUT' | 'DELETE', path: string, body?: object) {
  const isFile = body instanceof File;
  const response = await fetch(`/api${path}`, {
    method,
    headers: body && { 'Content-Type': isFile ? 'application/octet-stream' : 'application/json' },
    body: isFile ? body : body && JSON.stringify(body),
  }).catch(() => {
    throw new Error('The factory is closed. Start it again, then retry.');
  });
  if (response.ok) return response;
  const { message } = (await response.json().catch(() => ({}))) as { message?: string };
  throw new Error(message ?? 'That didn’t work. Please try again.');
}

export const createProject = async (kind: Kind, text: string, style: string, repo?: RepoChoice) =>
  ((await (await ask('POST', '/projects', { kind, text, style, repo })).json()) as { id: string }).id;
export const sendMessage = (id: string, text: string, files: string[] = []) =>
  ask('POST', `/projects/${id}/messages`, { text, files });
/** Returns the name the file got in the project. */
export const addFile = async (id: string, file: File) =>
  ((await (await ask('POST', `/projects/${id}/files?name=${encodeURIComponent(file.name)}`, file)).json()) as { name: string }).name;
export const makeSample = (id: string) => ask('POST', `/projects/${id}/sample`);
export const sampleLink = (id: string, at: number) => `/api/projects/${id}/sample?at=${at}`;
export const givenLink = (id: string, name: string) => `/api/projects/${id}/files/${name}`;
export const approve = (p: Project) => ask('POST', `/projects/${p.id}/approve`, { version: p.version });
export const connectRepo = (id: string, repo: RepoChoice) => ask('POST', `/projects/${id}/repo`, repo);
export const githubAccounts = async () =>
  (await (await fetch('/api/github-accounts')).json()) as string[];
export const retry = (id: string) => ask('POST', `/projects/${id}/retry`);
export const deleteProject = (id: string) => ask('DELETE', `/projects/${id}`);
export const playWindowsGame = (id: string) => ask('POST', `/projects/${id}/play-windows-game`);
export const showWindowsGame = (id: string) => ask('POST', `/projects/${id}/show-windows-game`);
export const appLink = (id: string) => `/api/projects/${id}/app`;
/** `all` shows the front, the side and two corners, and `compared` puts it beside the user's picture. */
export const modelLink = (id: string, { name, pictureAt }: Model, side: 'corner' | 'all' | 'compared' = 'corner') =>
  `/api/projects/${id}/models/${name}?at=${pictureAt}&side=${side}`;
export const modelFileLink = (id: string, { name, pictureAt }: Model) =>
  `/api/projects/${id}/models/${name}/file?at=${pictureAt}`;
export const sendAboutArt = (id: string, name: string, text: string, files: string[]) =>
  ask('POST', `/projects/${id}/art/${name}/messages`, { text, files });
export const approveArt = (id: string, { name, pictureAt }: Model) =>
  ask('POST', `/projects/${id}/art/${name}/approve`, { pictureAt });
export const leaveArtToTeam = (id: string) => ask('POST', `/projects/${id}/leave-art-to-team`);
export const soundLink = (id: string, { name, madeAt }: SoundPiece, version: number) =>
  `/api/projects/${id}/sounds/${name}/${version}?at=${madeAt}`;
export const screenLink = (id: string, { name, madeAt }: ScreenPiece) =>
  `/api/projects/${id}/screens/${name}/picture?at=${madeAt}`;
export const liveScreenLink = (id: string, { name }: ScreenPiece) => `/api/projects/${id}/screens/${name}/live`;
type Made = 'sounds' | 'screens';
export const sendAbout = (id: string, what: Made, name: string, text: string, files: string[]) =>
  ask('POST', `/projects/${id}/${what}/${name}/messages`, { text, files });
export const approveMade = (id: string, what: Made, pieces: ScreenPiece[]) =>
  ask('POST', `/projects/${id}/approve-${what}`, { pieces: pieces.map(({ name, madeAt }) => ({ name, madeAt })) });
export const leaveSoundsToTeam = (id: string) => ask('POST', `/projects/${id}/leave-sounds-to-team`);
export const pictureLink = (id: string, at: number) => `/api/projects/${id}/picture?at=${at}`;
export const saveSettings = (settings: Settings) => ask('PUT', '/settings', settings);
/** Opens a folder window on this PC. Null means the user closed it. */
export const chooseFolder = async () =>
  ((await (await ask('POST', '/choose-folder')).json()) as { folder: string | null }).folder;
