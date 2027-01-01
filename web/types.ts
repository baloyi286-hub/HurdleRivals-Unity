// tslint:disable
/* eslint-disable */

/** 3D Vector. */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** 3D Position as a tuple. */
export type Position3D = [number, number, number];

/** Represents an object in the 3D scene. */
export interface Entity3D {
  id: string | number;
  type?: string;
  position: Vec3 | Position3D;
  rotation?: Vec3 | Position3D;
  scale?: Vec3 | Position3D;
  velocity?: Vec3;
  active?: boolean;
  [key: string]: any;
}

/** Represents a particle in a particle system. */
export interface Particle {
  id: string | number;
  position: Vec3 | Position3D;
  velocity?: Vec3 | Position3D;
  life: number;
  maxLife: number;
  color?: string;
  size?: number;
  [key: string]: any;
}

export type AthleteId = 'john' | 'mary' | 'kai' | 'nova' | 'riley' | 'jules' | 'mika' | 'sam';

export type AthleteAnimState =
  | 'idle'
  | 'crouch'
  | 'accel'
  | 'run'
  | 'jump'
  | 'hurdle'
  | 'roll'
  | 'land'
  | 'push'
  | 'pushed'
  | 'stumble'
  | 'fall'
  | 'getup'
  | 'victory'
  | 'defeat';

export interface RunnerAnimData {
  animState: AthleteAnimState;
  stateTime: number;
  speedRatio: number;
  lateralLean: number;
  pushDir: number; // -1 left, +1 right
  y: number;
  vy: number;
  surging: boolean;
  /** Authoritative impact metadata and distance-driven stride phase. */
  impact?: import("./career/racePhysics").Impact;
  gait?: number;
}

export interface RaceHudSnapshot {
  playerId: AthleteId;
  rivalId: AthleteId;
  playerProgress: number; // 0..1
  rivalProgress: number; // 0..1
  playerScore: number;
  rivalScore: number;
  powerMeter: number; // 0..100
  surgeActive: boolean;
  surgeReady: boolean;
  shoveReady: boolean;
  leadMeters: number; // + ahead, - behind
  rank: 1 | 2;
  streak: number;
  countdownLabel: string; // '3' | '2' | '1' | 'GO!' | ''
  calloutText: string;
  calloutTone: 'gold' | 'cyan' | 'orange' | 'red';
  calloutId: number;
  heatName: string;
  playerStatusTag: string; // '', 'SURGE!', 'STUMBLE!', 'RECOVERING'
  rivalStatusTag: string;
}
