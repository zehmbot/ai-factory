/** Who works on each kind of project. Shared by the server and the interface. */

export type Kind = 'web' | 'game';
export type DeveloperId = 'front' | 'back' | 'gamedev' | 'art' | 'sound' | 'design' | 'level';
export type RoleId =
  | 'research'
  | 'pm'
  | 'cto'
  | 'gamedesign'
  | DeveloperId
  | 'test'
  | 'review';
export type Seat = RoleId | 'you';

type Crew = {
  /** Everyone with an office, in the order of the offices. */
  roles: RoleId[];
  /** Decides what people see and do. */
  designer: 'design' | 'gamedesign';
  /** Who can be given a task. */
  developers: DeveloperId[];
  /** The developers who have a say in the stack. */
  advisers: DeveloperId[];
  /** Fixes it when nothing starts. */
  lead: DeveloperId;
  /** Shows the finished work in the last meeting, together with the advisers and checkers. */
  host: RoleId;
};

export const CREWS: Record<Kind, Crew> = {
  web: {
    roles: ['research', 'pm', 'cto', 'design', 'front', 'back', 'test', 'review'],
    designer: 'design',
    developers: ['front', 'back'],
    advisers: ['front', 'back'],
    lead: 'back',
    host: 'pm',
  },
  game: {
    roles: ['research', 'pm', 'cto', 'gamedesign', 'level', 'art', 'sound', 'gamedev', 'design', 'test', 'review'],
    designer: 'gamedesign',
    developers: ['gamedev', 'art', 'sound', 'design', 'level'],
    advisers: ['gamedev', 'art'],
    lead: 'gamedev',
    host: 'gamedesign',
  },
};

export type Effort = 'low' | 'medium' | 'high';

/** Judgement calls get the most thought, and routine work the least, to spare the Claude plan. */
export const RECOMMENDED_EFFORT: Record<RoleId, Effort> = {
  research: 'low',
  pm: 'medium',
  cto: 'high',
  design: 'medium',
  gamedesign: 'medium',
  front: 'medium',
  back: 'medium',
  gamedev: 'medium',
  art: 'medium',
  sound: 'medium',
  level: 'medium',
  test: 'low',
  review: 'high',
};
