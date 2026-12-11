import {MusicTrack} from './utils/helper';

export const TOTAL_LEVELS = 3;

export const THEME = {
  fontFamily: "'Fredoka', 'Outfit', system-ui, sans-serif",
  displayFont: "'Bungee', 'Fredoka', system-ui, sans-serif",
  sky: '#6ec4ff',
  horizonFog: '#a7dcff',
  trackOrange: '#ea5a26',
  trackOrangeDark: '#cf4819',
  infieldGreen: '#3ea342',
  infieldStripe: '#4ab84e',
  johnPrimary: '#1e293b',
  johnAccent: '#38bdf8',
  maryPrimary: '#f97316',
  maryAccent: '#a855f7',
  gold: '#facc15',
  danger: '#ef4444',
  uiRadius: '14px',
  borderWidth: '3px',
};

export interface HeatDefinition {
  level: number;
  name: string;
  raceLength: number;
  hurdleRows: number;
  rivalSpeedMult: number;
  rivalJumpSkill: number;
  rivalShoveChance: number;
  doubleHurdleRate: number;
}

export const HEATS: readonly HeatDefinition[] = [
  {
    level: 1,
    name: 'Stadium Qualifier',
    raceLength: 210,
    hurdleRows: 9,
    rivalSpeedMult: 0.94,
    rivalJumpSkill: 0.84,
    rivalShoveChance: 0.25,
    doubleHurdleRate: 0.0,
  },
  {
    level: 2,
    name: 'Golden Semifinal',
    raceLength: 265,
    hurdleRows: 12,
    rivalSpeedMult: 1.0,
    rivalJumpSkill: 0.9,
    rivalShoveChance: 0.45,
    doubleHurdleRate: 0.35,
  },
  {
    level: 3,
    name: 'Championship Final',
    raceLength: 320,
    hurdleRows: 15,
    rivalSpeedMult: 1.055,
    rivalJumpSkill: 0.94,
    rivalShoveChance: 0.65,
    doubleHurdleRate: 0.55,
  },
];

/** Background music tracks available for the game to use. */
export const AVAILABLE_MUSIC_TRACKS: readonly MusicTrack[] = [
  {
    name: 'stadium_rush',
    url: 'https://storage.googleapis.com/assets-gen-playground/musiclibrary/stadium_rush.mp3',
    description:
      'High-energy stadium anthem with stomp-claps, guitar and brass, 140 BPM. Use this for sports, competitive or score-attack games.',
  },
  {
    name: 'nitro_circuit',
    url: 'https://storage.googleapis.com/assets-gen-playground/musiclibrary/nitro_circuit.mp3',
    description:
      'Fast drum and bass with rolling bass, 170 BPM. Use this for racing or high-speed runner games.',
  },
];

/** Game configuration schema. */
export const CONFIG = {
  // --- Game ---
  title: {
    value: 'Hurdle Rivals',
    type: 'string',
    label: 'Game Title',
    group: 'GAME',
  },
  baseCanvasWidth: {
    value: 1280,
    type: 'number',
    label: 'Base Canvas Width',
    group: 'GAME',
  },
  baseCanvasHeight: {
    value: 720,
    type: 'number',
    label: 'Base Canvas Height',
    group: 'GAME',
  },

  // --- Camera ---
  fov: {
    value: 58,
    type: 'number',
    label: 'Field of View',
    group: 'Camera',
    min: 40,
    max: 90,
    step: 2,
  },
  cameraX: {
    value: 0,
    type: 'number',
    label: 'Camera X',
    group: 'Camera',
  },
  cameraY: {
    value: 3.4,
    type: 'number',
    label: 'Camera Y',
    group: 'Camera',
  },
  cameraZ: {
    value: 6.4,
    type: 'number',
    label: 'Camera Z',
    group: 'Camera',
  },

  // --- Visuals / Theme ---
  backgroundColor: {
    value: '#6ec4ff',
    type: 'color',
    label: 'Background Color',
    group: 'THEME',
  },
  primaryColor: {
    value: '#ea5a26',
    type: 'color',
    label: 'Primary Color',
    group: 'THEME',
  },
  fontFamily: {
    value: "'Fredoka', system-ui, sans-serif",
    type: 'string',
    label: 'Font Family',
    group: 'THEME',
  },
  ambientColor: {
    value: '#e0f2fe',
    type: 'color',
    label: 'Ambient Light Color',
    group: 'Visuals',
  },
  ambientIntensity: {
    value: 1.5,
    type: 'number',
    label: 'Ambient Intensity',
    group: 'Visuals',
    min: 1.0,
    max: 4.0,
    step: 0.1,
  },
  sunColor: {
    value: '#fff7e0',
    type: 'color',
    label: 'Sun Color',
    group: 'Visuals',
  },
  sunIntensity: {
    value: 3.4,
    type: 'number',
    label: 'Sun Intensity',
    group: 'Visuals',
    min: 2.0,
    max: 8.0,
    step: 0.1,
  },
  hemiSkyColor: {
    value: '#7dd3fc',
    type: 'color',
    label: 'Hemisphere Sky Color',
    group: 'Visuals',
  },
  hemiGroundColor: {
    value: '#4d7c3f',
    type: 'color',
    label: 'Hemisphere Ground Color',
    group: 'Visuals',
  },
  hemiIntensity: {
    value: 1.35,
    type: 'number',
    label: 'Hemisphere Intensity',
    group: 'Visuals',
    min: 0.5,
    max: 2.5,
    step: 0.1,
  },

  // --- Physics & Movement ---
  gravity: {
    value: -26,
    type: 'number',
    label: 'Jump Gravity',
    group: 'Physics',
    min: -40,
    max: -14,
    step: 1,
  },
  baseSprintSpeed: {
    value: 16.5,
    type: 'number',
    label: 'Sprint Speed',
    group: 'World',
    min: 12,
    max: 24,
    step: 0.5,
  },
  surgeSpeedBonus: {
    value: 6.5,
    type: 'number',
    label: 'Surge Speed Bonus',
    group: 'World',
    min: 3,
    max: 12,
    step: 0.5,
  },
  jumpVelocity: {
    value: 10.6,
    type: 'number',
    label: 'Jump Velocity',
    group: 'Physics',
    min: 8,
    max: 14,
    step: 0.2,
  },
  lateralSpeed: {
    value: 8.5,
    type: 'number',
    label: 'Lane Steer Speed',
    group: 'World',
    min: 5,
    max: 14,
    step: 0.5,
  },
  shovePower: {
    value: 1.0,
    type: 'number',
    label: 'Shove Impact',
    group: 'Rules',
    min: 0.5,
    max: 2.0,
    step: 0.1,
  },
  hurdleHeight: {
    value: 1.05,
    type: 'number',
    label: 'Hurdle Height',
    group: 'World',
    min: 0.8,
    max: 1.4,
    step: 0.05,
  },
  surgeDurationSec: {
    value: 2.6,
    type: 'number',
    label: 'Surge Duration (s)',
    group: 'Rules',
    min: 1.5,
    max: 5.0,
    step: 0.1,
  },

  // --- Controls & Touch Tuning ---
  touchDeadZone: {
    value: 0.14,
    type: 'number',
    label: 'Touch Dead Zone',
    group: 'CONTROLS',
    min: 0.05,
    max: 0.3,
    step: 0.01,
  },
  touchSteerExpo: {
    value: 1.5,
    type: 'number',
    label: 'Touch Steer Curve',
    group: 'CONTROLS',
    min: 1.0,
    max: 2.2,
    step: 0.1,
  },
  steerRate: {
    value: 13,
    type: 'number',
    label: 'Steer Response',
    group: 'CONTROLS',
    min: 6,
    max: 20,
    step: 1,
  },
  steerReturnRate: {
    value: 18,
    type: 'number',
    label: 'Steer Return Rate',
    group: 'CONTROLS',
    min: 10,
    max: 24,
    step: 1,
  },
  stickRadiusPx: {
    value: 58,
    type: 'number',
    label: 'Stick Radius (px)',
    group: 'CONTROLS',
    min: 44,
    max: 72,
    step: 2,
  },
  autoAccelerateOnTouch: {
    value: true,
    type: 'boolean',
    label: 'Auto Sprint',
    group: 'CONTROLS',
  },
  steerAssistBlend: {
    value: 0.24,
    type: 'number',
    label: 'Touch Steer Assist',
    group: 'CONTROLS',
    min: 0,
    max: 0.5,
    step: 0.02,
  },

  // --- System ---
  targetFPS: {
    value: 60,
    type: 'number',
    label: 'Target FPS',
    group: 'SYSTEM',
  },
  stepMs: {
    value: 1000 / 60,
    type: 'number',
    label: 'Step MS',
    group: 'SYSTEM',
  },
  maxSubSteps: {
    value: 5,
    type: 'number',
    label: 'Max Sub Steps',
    group: 'SYSTEM',
  },

  // --- Audio ---
  defaultMusicVolume: {
    value: 0.22,
    type: 'number',
    label: 'Default Music Volume',
    group: 'AUDIO',
    min: 0,
    max: 1,
    step: 0.05,
  },
  defaultSfxVolume: {
    value: 0.65,
    type: 'number',
    label: 'Default SFX Volume',
    group: 'AUDIO',
    min: 0,
    max: 1,
    step: 0.05,
  },
  backgroundMusicUrl: {
    value:
      'https://storage.googleapis.com/assets-gen-playground/musiclibrary/stadium_rush.mp3',
    type: 'string',
    label: 'Background Music URL',
    group: 'AUDIO',
  },
};

// Merge customized config values if present (injected by Playground)
const {playgroundConfig} = globalThis as {
  playgroundConfig?: Record<string, unknown>;
};
if (playgroundConfig) {
  for (const [key, value] of Object.entries(playgroundConfig)) {
    if (key in CONFIG) {
      Object.assign(CONFIG[key as keyof typeof CONFIG], {value});
    }
  }
}

/** Type helper for reading values in game code. */
export type ConfigKey = keyof typeof CONFIG;

/**
 * Gets a configuration value by key.
 * @param key The configuration key.
 * @return The configuration value.
 */
export function getConfig<K extends ConfigKey>(
  key: K,
): (typeof CONFIG)[K]['value'] {
  return CONFIG[key].value;
}

/** Optional presets for the game. */
export const PRESETS = {};
