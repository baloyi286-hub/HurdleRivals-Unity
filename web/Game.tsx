import {Canvas, useFrame, useThree} from '@react-three/fiber';
import {SplitScreenRenderer} from './SplitScreenRenderer';
import {Bloom, EffectComposer} from '@react-three/postprocessing';
import {Physics} from '@react-three/rapier';
import type {MutableRefObject} from 'react';
import React, {
  Component,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import {AthleteCharacter} from './components/AthleteCharacter';
import {
  HurdleField,
  generateHeatHurdles,
  type HurdleData,
} from './components/HurdleSystem';
import {
  ParticleSystem,
  type ParticlePoolApi,
} from './components/ParticleSystem';
import {StadiumEnvironment} from './components/StadiumEnvironment';
import type {TouchState} from './components/TouchControls';
import {HEATS, TOTAL_LEVELS, getConfig} from './constants';
import {type InputSnapshot, useInput} from './input';
import {
  LANE_CENTERS,
  RUNNER_MAX_LAT,
  approach,
  createTrackSample,
  sampleTrack,
  shapeAxis,
} from './trackMath';
import type {
  AthleteAnimState,
  AthleteId,
  RaceHudSnapshot,
  RunnerAnimData,
} from './types';
import {type GameState, gameAudio} from './utils/helper';

// Static camera config outside component so React never resets camera on re-renders
const INITIAL_CAMERA_CONFIG = {
  fov: 58,
  near: 0.1,
  far: 420,
  position: [46, 3.6, 42.5] as [number, number, number],
};

// Pre-allocated scratch vectors for zero-GC useFrame loops
const _camDesired = new THREE.Vector3();
const _camLookAt = new THREE.Vector3();
const _sunFocus = new THREE.Vector3();
const _sunForward = new THREE.Vector3();
const _playerSample = createTrackSample();
const _rivalSample = createTrackSample();

const SUN_FOCUS_DISTANCE = 14;
const SUN_OFFSET: readonly [number, number, number] = [24, 42, 18];
const SUN_SHADOW_EXTENT = 32;

interface RunnerSim {
  s: number; // arc distance along oval track
  lat: number; // lateral offset (-4.15..+4.15)
  latVel: number;
  steerSmoothed: number;
  speed: number;
  y: number;
  vy: number;
  grounded: boolean;
  animState: AthleteAnimState;
  stateTime: number;
  stumbleTimer: number;
  fallTimer: number;
  getupTimer: number;
  pushTimer: number;
  pushedTimer: number;
  pushCooldown: number;
  pushDir: number;
  landTimer: number;
  jumpStartS: number;
  jumpBufferTimer: number;
  surgeTimer: number;
  powerMeter: number; // 0..100
  score: number;
  streak: number;
  footstepAccum: number;
  finished: boolean;
  // AI specific
  aiTargetLat: number;
  aiLaneTimer: number;
  aiCloseTimer: number;
}

function createRunnerSim(startLat: number): RunnerSim {
  return {
    s: 0,
    lat: startLat,
    latVel: 0,
    steerSmoothed: 0,
    speed: 0,
    y: 0,
    vy: 0,
    grounded: true,
    animState: 'crouch',
    stateTime: 0,
    stumbleTimer: 0,
    fallTimer: 0,
    getupTimer: 0,
    pushTimer: 0,
    pushedTimer: 0,
    pushCooldown: 0,
    pushDir: 1,
    landTimer: 0,
    jumpStartS: -100,
    jumpBufferTimer: 0,
    surgeTimer: 0,
    powerMeter: 18,
    score: 0,
    streak: 0,
    footstepAccum: 0,
    finished: false,
    aiTargetLat: startLat,
    aiLaneTimer: 0.8,
    aiCloseTimer: 0,
  };
}

function syncAnimData(sim: RunnerSim, out: RunnerAnimData, baseSpeed: number) {
  out.animState = sim.animState;
  out.stateTime = sim.stateTime;
  out.speedRatio = Math.min(1.5, sim.speed / Math.max(1, baseSpeed));
  out.lateralLean = THREE.MathUtils.clamp(sim.latVel / 8, -1, 1);
  out.pushDir = sim.pushDir;
  out.y = sim.y;
  out.vy = sim.vy;
  out.surging = sim.surgeTimer > 0;
}

/** Directional sun whose shadow frustum follows the camera for crisp shadows around the entire oval. */
function SunLight() {
  const lightRef = useRef<THREE.DirectionalLight>(null);
  const {camera} = useThree();

  useFrame(() => {
    const light = lightRef.current;
    if (!light) return;
    camera.getWorldDirection(_sunForward);
    _sunFocus
      .copy(camera.position)
      .addScaledVector(_sunForward, SUN_FOCUS_DISTANCE);
    _sunFocus.y = 0;

    light.position.set(
      _sunFocus.x + SUN_OFFSET[0],
      _sunFocus.y + SUN_OFFSET[1],
      _sunFocus.z + SUN_OFFSET[2],
    );
    light.target.position.copy(_sunFocus);
    light.target.updateMatrixWorld();
  });

  return (
    <directionalLight
      ref={lightRef}
      intensity={getConfig('sunIntensity')}
      color={getConfig('sunColor')}
      castShadow
      shadow-mapSize={[1024, 1024]}
      shadow-camera-near={1}
      shadow-camera-far={120}
      shadow-camera-left={-SUN_SHADOW_EXTENT}
      shadow-camera-right={SUN_SHADOW_EXTENT}
      shadow-camera-top={SUN_SHADOW_EXTENT}
      shadow-camera-bottom={-SUN_SHADOW_EXTENT}
      shadow-bias={-0.0005}
      shadow-normalBias={0.025}
    />
  );
}

interface RaceSceneProps {
  gameState: GameState;
  setGameState: React.Dispatch<React.SetStateAction<GameState>>;
  gameStateRef: MutableRefObject<GameState>;
  inputRef: MutableRefObject<InputSnapshot>;
  touchRef: MutableRefObject<TouchState>;
  assistOnRef: MutableRefObject<boolean>;
  selectedAthlete: AthleteId;
  isPaused: boolean;
  onToggleMenu: () => void;
  onHudUpdate: (hud: RaceHudSnapshot) => void;
}

function RaceScene({
  gameState,
  setGameState,
  gameStateRef,
  inputRef,
  touchRef,
  assistOnRef,
  selectedAthlete,
  isPaused,
  onToggleMenu,
  onHudUpdate,
  multiplayer,
  rivalCameraRef,
}: RaceSceneProps & {multiplayer: boolean; rivalCameraRef: MutableRefObject<THREE.PerspectiveCamera | null>}) {
  const {camera, size, gl, scene} = useThree();
  const diagnosticsLoggedRef = useRef(false);

  const level = Math.min(TOTAL_LEVELS, Math.max(1, gameState.level || 1));
  const heat = HEATS[level - 1];
  const raceLength = heat.raceLength;
  const rivalAthlete: AthleteId = selectedAthlete === 'john' ? 'mary' : 'john';

  // Deterministic hurdle layout for this Heat
  const hurdles = useMemo<HurdleData[]>(
    () => generateHeatHurdles(level, raceLength),
    [level, raceLength],
  );

  // Refs for 3D transforms & particles (mutated imperatively every frame)
  const playerGroupRef = useRef<THREE.Group>(null);
  const rivalGroupRef = useRef<THREE.Group>(null);
  const playerShadowRef = useRef<THREE.Mesh>(null);
  const rivalShadowRef = useRef<THREE.Mesh>(null);
  const shoveRingRef = useRef<THREE.Mesh>(null);
  const particlesRef = useRef<ParticlePoolApi>(null);
  const crowdExcitementRef = useRef(0.35);

  const playerAnimRef = useRef<RunnerAnimData>({
    animState: 'crouch',
    stateTime: 0,
    speedRatio: 0,
    lateralLean: 0,
    pushDir: 1,
    y: 0,
    vy: 0,
    surging: false,
  });
  const rivalAnimRef = useRef<RunnerAnimData>({
    animState: 'crouch',
    stateTime: 0,
    speedRatio: 0,
    lateralLean: 0,
    pushDir: -1,
    y: 0,
    vy: 0,
    surging: false,
  });

  // Core simulation state (kept in ref for 60fps zero-re-render updates)
  const simRef = useRef({
    player: createRunnerSim(-1.2),
    rival: createRunnerSim(1.2),
    countdownTimer: 1.85,
    lastCountdownTick: 4,
    goBannerTimer: 0,
    raceStarted: false,
    raceFinished: false,
    finishDelayTimer: 0,
    winner: null as 'player' | 'rival' | null,
    hitStopTimer: 0,
    shakeTimer: 0,
    shakeIntensity: 0,
    hudTimer: 0,
    prevRivalJump: false,
    prevRivalPush: false,
    calloutText: '',
    calloutTone: 'gold' as 'gold' | 'cyan' | 'orange' | 'red',
    calloutId: 0,
    calloutTimer: 0,
    // Edge-trigger trackers for keyboard actions
    prevJumpKey: false,
    prevPushKey: false,
    prevSurgeKey: false,
    prevCancelKey: false,
    scoreBase: gameState.score,
  });

  const triggerCallout = (
    text: string,
    tone: 'gold' | 'cyan' | 'orange' | 'red',
  ) => {
    const s = simRef.current;
    s.calloutText = text;
    s.calloutTone = tone;
    s.calloutId += 1;
    s.calloutTimer = 1.15;
  };

  // Position characters & camera neatly at starting line on initial mount
  useEffect(() => {
    const p = simRef.current.player;
    const r = simRef.current.rival;
    sampleTrack(p.s, p.lat, _playerSample);
    sampleTrack(r.s, r.lat, _rivalSample);
    if (playerGroupRef.current) {
      playerGroupRef.current.position.set(_playerSample.x, 0, _playerSample.z);
      playerGroupRef.current.rotation.y = _playerSample.rotY;
    }
    if (rivalGroupRef.current) {
      rivalGroupRef.current.position.set(_rivalSample.x, 0, _rivalSample.z);
      rivalGroupRef.current.rotation.y = _rivalSample.rotY;
    }
    camera.position.set(
      _playerSample.x - _playerSample.tx * 7.2,
      3.5,
      _playerSample.z - _playerSample.tz * 7.2,
    );
    camera.lookAt(
      _playerSample.x + _playerSample.tx * 6,
      1.3,
      _playerSample.z + _playerSample.tz * 6,
    );
  }, [camera]);

  useFrame(({clock}, rawDelta) => {
    if (!diagnosticsLoggedRef.current && clock.elapsedTime > 3) {
      diagnosticsLoggedRef.current = true;
      let meshes = 0;
      scene.traverse((obj) => { if ((obj as THREE.Mesh).isMesh) meshes++; });
      console.info('[HurdleRivals] Scene diagnostic', JSON.stringify({meshes, camera:camera.position.toArray(), cameraDirection:camera.getWorldDirection(new THREE.Vector3()).toArray(), drawCalls:gl.info.render.calls, triangles:gl.info.render.triangles, viewport:[size.width,size.height], gameStatus:gameStateRef.current.status}));
    }
    const sim = simRef.current;
    const input = inputRef.current;
    const phoneOne = window.HurdleControllers?.get(1);
    if (phoneOne && multiplayer) {
      input.actions.left = phoneOne.left;
      input.actions.right = phoneOne.right;
      input.actions.up = phoneOne.jump;
      input.actions.confirm = phoneOne.jump;
      input.actions.push = phoneOne.push;
      input.actions.surge = phoneOne.surge;
    }
    const touch = touchRef.current;
    const dtRaw = Math.min(rawDelta, 0.08);
    // Countdown uses wall-clock elapsed time, not simulation time: on slower
    // TV hardware a frame can exceed 80ms and must not stretch 3-2-1-GO.
    const countdownElapsed = Math.min(rawDelta, 0.5);

    // Handle Escape key edge-trigger cleanly for pause/menu toggle
    if (input) {
      const cancelDown = input.actions.cancel;
      if (cancelDown && !sim.prevCancelKey) {
        if (gameStateRef.current.status === 'PLAYING') {
          onToggleMenu();
        }
      }
      sim.prevCancelKey = cancelDown;
    }

    // Idle scenic stadium orbit on START screen
    if (gameStateRef.current.status === 'START') {
      const t = clock.getElapsedTime();
      sim.player.animState = 'idle';
      sim.rival.animState = 'idle';
      syncAnimData(sim.player, playerAnimRef.current, 16);
      syncAnimData(sim.rival, rivalAnimRef.current, 16);

      sampleTrack(0, 0, _playerSample);
      const orbitAngle = Math.sin(t * 0.35) * 0.42;
      const dist = 6.6;
      camera.position.set(
        _playerSample.x + Math.sin(orbitAngle) * dist,
        2.7 + Math.sin(t * 0.6) * 0.2,
        _playerSample.z + Math.cos(orbitAngle) * dist,
      );
      camera.lookAt(_playerSample.x, 1.3, _playerSample.z - 2.0);
      return;
    }

    if (isPaused) return;

    // Brief hit-stop micro-punch on shoves
    if (sim.hitStopTimer > 0) {
      sim.hitStopTimer = Math.max(0, sim.hitStopTimer - dtRaw);
      return;
    }

    const dt = dtRaw;
    const baseSpeed = getConfig('baseSprintSpeed');
    const surgeBonus = getConfig('surgeSpeedBonus');
    const jumpVel = getConfig('jumpVelocity');
    const gravity = getConfig('gravity');
    const lateralSpeed = getConfig('lateralSpeed');
    const shovePower = getConfig('shovePower');
    const surgeDur = getConfig('surgeDurationSec');
    const usingTouch = touch.usingTouch;
    const extraAssist = assistOnRef.current;

    const p = sim.player;
    const r = sim.rival;

    // Decay crowd excitement gently
    crowdExcitementRef.current = approach(
      crowdExcitementRef.current,
      sim.raceFinished ? 1.0 : 0.35,
      1.2,
      dt,
    );

    if (sim.calloutTimer > 0) {
      sim.calloutTimer -= dt;
      if (sim.calloutTimer <= 0) sim.calloutText = '';
    }
    if (sim.goBannerTimer > 0) {
      sim.goBannerTimer = Math.max(0, sim.goBannerTimer - dt);
    }

    // --- 1. LAUNCH COUNTDOWN BEAT (3 · 2 · 1 · GO!) ---
    if (!sim.raceStarted) {
      sim.countdownTimer -= countdownElapsed;
      const tick = Math.ceil(sim.countdownTimer / 0.6);
      if (tick < sim.lastCountdownTick && tick >= 1 && tick <= 3) {
        sim.lastCountdownTick = tick;
        gameAudio.playCrispClick();
        crowdExcitementRef.current = 0.7;
      }
      if (sim.countdownTimer <= 0) {
        sim.raceStarted = true;
        sim.goBannerTimer = 0.65;
        p.animState = 'accel';
        r.animState = 'accel';
        p.speed = baseSpeed * 0.45;
        r.speed = baseSpeed * 0.45;
        gameAudio.playConfirmSelect();
        crowdExcitementRef.current = 1.0;
        sampleTrack(p.s, p.lat, _playerSample);
        particlesRef.current?.emitDust(
          _playerSample.x,
          0,
          _playerSample.z,
          8,
          true,
        );
      } else {
        // Keep runners crouched & camera smoothly settled behind start blocks
        p.animState = 'crouch';
        r.animState = 'crouch';
        syncAnimData(p, playerAnimRef.current, baseSpeed);
        syncAnimData(r, rivalAnimRef.current, baseSpeed);
      }
    }

    // --- 2. ACTIVE RACE PHYSICS & CONTROLS ---
    const actions = input?.actions;
    const jumpKeyNow = Boolean(actions?.confirm || actions?.up);
    const pushKeyNow = Boolean(actions?.push);
    const surgeKeyNow = Boolean(actions?.surge);

    const jumpPressed =
      (jumpKeyNow && !sim.prevJumpKey) || (touch.taps.jump ?? 0) > 0;
    const pushPressed =
      (pushKeyNow && !sim.prevPushKey) || (touch.taps.push ?? 0) > 0;
    const surgePressed =
      (surgeKeyNow && !sim.prevSurgeKey) || (touch.taps.surge ?? 0) > 0;

    if (touch.taps.jump) touch.taps.jump = 0;
    if (touch.taps.push) touch.taps.push = 0;
    if (touch.taps.surge) touch.taps.surge = 0;

    sim.prevJumpKey = jumpKeyNow;
    sim.prevPushKey = pushKeyNow;
    sim.prevSurgeKey = surgeKeyNow;

    const inShoveRange =
      sim.raceStarted &&
      !sim.raceFinished &&
      p.fallTimer <= 0 &&
      p.getupTimer <= 0 &&
      r.fallTimer <= 0 &&
      r.getupTimer <= 0 &&
      Math.abs(p.s - r.s) < (extraAssist ? 2.7 : 2.25) &&
      Math.abs(p.lat - r.lat) < (extraAssist ? 2.9 : 2.45);

    if (sim.raceStarted && !sim.raceFinished) {
      // --- PLAYER INPUTS ---
      const kbSteer = (actions?.right ? 1 : 0) - (actions?.left ? 1 : 0);
      let rawSteer = touch.stickActive
        ? shapeAxis(
            touch.stickX,
            getConfig('touchDeadZone'),
            getConfig('touchSteerExpo'),
          )
        : kbSteer;

      // Subtle ergonomic touch lane-edge assist (only when usingTouch)
      if (usingTouch && !touch.stickActive) {
        const edgeBlend = getConfig('steerAssistBlend');
        if (p.lat > RUNNER_MAX_LAT - 0.6) rawSteer -= edgeBlend;
        else if (p.lat < -RUNNER_MAX_LAT + 0.6) rawSteer += edgeBlend;
      }

      const steerRate =
        rawSteer === 0
          ? getConfig('steerReturnRate')
          : getConfig('steerRate');
      p.steerSmoothed = approach(p.steerSmoothed, rawSteer, steerRate, dt);

      // Buffer jump input so taps slightly before landing always trigger cleanly
      const jumpBufferWindow = usingTouch ? 0.2 : 0.12;
      if (jumpPressed) {
        p.jumpBufferTimer = jumpBufferWindow;
      } else if (p.jumpBufferTimer > 0) {
        p.jumpBufferTimer = Math.max(0, p.jumpBufferTimer - dt);
      }

      // Power Surge activation
      if (
        surgePressed &&
        p.powerMeter >= 50 &&
        p.surgeTimer <= 0 &&
        p.fallTimer <= 0 &&
        p.getupTimer <= 0
      ) {
        const chargeFrac = p.powerMeter / 100;
        p.surgeTimer = Math.max(1.7, surgeDur * chargeFrac);
        p.stumbleTimer = 0;
        gameAudio.playPowerupChime();
        crowdExcitementRef.current = 0.95;
        triggerCallout('POWER SURGE!', 'cyan');
      }

      // Shove action!
      if (
        pushPressed &&
        p.pushCooldown <= 0 &&
        p.fallTimer <= 0 &&
        p.getupTimer <= 0
      ) {
        p.pushCooldown = 0.72;
        p.pushTimer = 0.26;
        p.pushDir = r.lat >= p.lat ? 1 : -1;
        gameAudio.playMeleePunch();

        if (inShoveRange) {
          // Solid shoulder check on rival!
          const dir = r.lat >= p.lat ? 1 : -1;
          r.pushDir = dir;
          r.latVel = dir * 6.5 * shovePower;
          r.pushedTimer = 0.22;
          if (shovePower >= 0.85) {
            r.fallTimer = 0.58;
            r.getupTimer = 0.45;
            r.speed = Math.min(r.speed, baseSpeed * 0.22);
          } else {
            r.stumbleTimer = 0.85;
            r.speed *= 0.45;
          }
          r.streak = 0;
          p.score += 150;
          p.powerMeter = Math.min(100, p.powerMeter + 26);
          sim.hitStopTimer = 0.045;
          sim.shakeTimer = 0.22;
          sim.shakeIntensity = 0.28;
          crowdExcitementRef.current = 1.0;
          triggerCallout('SHOVE! +150', 'orange');

          sampleTrack(r.s, r.lat, _rivalSample);
          particlesRef.current?.emitImpact(
            _rivalSample.x,
            1.1,
            _rivalSample.z,
            '#facc15',
            18,
          );
        }
      }

      // --- UPDATE RUNNER HELPER ---
      const stepRunner = (
        runner: RunnerSim,
        isPlayer: boolean,
        targetSteer: number,
        wantsJump: boolean,
        topSpeedMult: number,
      ) => {
        runner.stateTime += dt;
        if (runner.pushCooldown > 0) runner.pushCooldown -= dt;
        if (runner.pushTimer > 0) runner.pushTimer -= dt;
        if (runner.pushedTimer > 0) runner.pushedTimer -= dt;
        if (runner.landTimer > 0) runner.landTimer -= dt;

        // Surge drain
        if (runner.surgeTimer > 0) {
          runner.surgeTimer = Math.max(0, runner.surgeTimer - dt);
          runner.powerMeter = Math.max(
            0,
            runner.powerMeter - (100 / Math.max(1, surgeDur)) * dt,
          );
        }

        // State timers: fall -> getup -> sprint
        const immobile = runner.fallTimer > 0 || runner.getupTimer > 0;
        if (runner.fallTimer > 0) {
          runner.fallTimer -= dt;
          runner.speed = approach(runner.speed, baseSpeed * 0.14, 7, dt);
          if (runner.fallTimer <= 0) {
            runner.stateTime = 0;
          }
        } else if (runner.getupTimer > 0) {
          runner.getupTimer -= dt;
          runner.speed = approach(runner.speed, baseSpeed * 0.42, 5, dt);
          if (runner.getupTimer <= 0) {
            runner.stateTime = 0;
          }
        } else {
          // Normal / stumbling / surging sprint velocity
          let desiredSpeed = baseSpeed * topSpeedMult;
          if (runner.streak >= 3) {
            desiredSpeed += Math.min(1.6, runner.streak * 0.35);
          }
          if (runner.surgeTimer > 0) {
            desiredSpeed += surgeBonus;
          }
          if (runner.stumbleTimer > 0) {
            runner.stumbleTimer -= dt;
            desiredSpeed *= 0.56;
          }
          const accelRate = runner.speed < desiredSpeed ? 3.8 : 5.5;
          runner.speed = approach(runner.speed, desiredSpeed, accelRate, dt);
        }

        // Jump initiation
        if (wantsJump && runner.grounded && !immobile) {
          runner.vy = jumpVel;
          runner.grounded = false;
          runner.jumpStartS = runner.s;
          runner.jumpBufferTimer = 0;
          runner.stateTime = 0;
          if (isPlayer) {
            gameAudio.playRetroJump();
          }
          sampleTrack(runner.s, runner.lat, _playerSample);
          particlesRef.current?.emitDust(
            _playerSample.x,
            0,
            _playerSample.z,
            5,
            true,
          );
        }

        // Vertical jump physics
        if (!runner.grounded) {
          runner.vy += gravity * dt;
          runner.y += runner.vy * dt;
          if (runner.y <= 0) {
            runner.y = 0;
            runner.vy = 0;
            runner.grounded = true;
            runner.landTimer = 0.14;
            runner.stateTime = 0;
            if (isPlayer) {
              gameAudio.playJumpLandingThud();
            }
            sampleTrack(runner.s, runner.lat, _playerSample);
            particlesRef.current?.emitDust(
              _playerSample.x,
              0,
              _playerSample.z,
              6,
              true,
            );
          }
        }

        // Lateral steering & damping
        const steerAuth = immobile ? 0.15 : runner.grounded ? 1.0 : 0.55;
        const targetLatVel = targetSteer * lateralSpeed * steerAuth;
        runner.latVel = approach(runner.latVel, targetLatVel, 14, dt);
        runner.lat = THREE.MathUtils.clamp(
          runner.lat + runner.latVel * dt,
          -RUNNER_MAX_LAT,
          RUNNER_MAX_LAT,
        );

        // Advance along curved track oval
        const prevS = runner.s;
        runner.s += runner.speed * dt;

        // Footstep dust + rhythmic subtle footstep SFX
        if (runner.grounded && !immobile && runner.speed > 4) {
          runner.footstepAccum += runner.speed * dt;
          if (runner.footstepAccum >= 3.1) {
            runner.footstepAccum = 0;
            sampleTrack(runner.s, runner.lat, _playerSample);
            particlesRef.current?.emitDust(
              _playerSample.x,
              0,
              _playerSample.z,
              2,
              false,
            );
            if (isPlayer) {
              gameAudio.playFootstepStone();
            }
          }
        }

        // Surge speed streaks
        if (runner.surgeTimer > 0 && Math.random() < 0.65) {
          sampleTrack(runner.s, runner.lat, _playerSample);
          particlesRef.current?.emitSurgeStreak(
            _playerSample.x,
            runner.y,
            _playerSample.z,
            _playerSample.tx,
            _playerSample.tz,
          );
        }

        // --- HURDLE COLLISION & CLEARANCE CHECK ---
        for (let i = 0; i < hurdles.length; i++) {
          const h = hurdles[i];
          const evaluated = isPlayer ? h.playerEvaluated : h.rivalEvaluated;
          if (evaluated) continue;

          // Runner crosses hurdle plane [h.s - 0.35 .. h.s + 0.5]
          if (prevS <= h.s + 0.35 && runner.s >= h.s - 0.35) {
            const inLane = Math.abs(runner.lat - h.lat) < h.width * 0.54;
            if (!inLane) {
              // Passed cleanly through an open lane gap!
              if (runner.s >= h.s + 0.35) {
                if (isPlayer) h.playerEvaluated = true;
                else h.rivalEvaluated = true;
              }
              continue;
            }

            if (isPlayer) h.playerEvaluated = true;
            else h.rivalEvaluated = true;

            const clearanceHeight =
              h.height - (isPlayer && extraAssist ? 0.36 : 0.25);

            if (runner.y >= clearanceHeight) {
              // CLEAN HURDLE CLEARANCE!
              const jumpDistBefore = h.s - runner.jumpStartS;
              const isPerfect = jumpDistBefore >= 0.8 && jumpDistBefore <= 4.3;
              runner.streak += 1;
              runner.speed = Math.min(
                baseSpeed + surgeBonus + 2,
                runner.speed + (isPerfect ? 1.85 : 0.9),
              );
              const pts = isPerfect ? 200 : 100;
              runner.score += pts + Math.min(100, (runner.streak - 1) * 20);
              runner.powerMeter = Math.min(
                100,
                runner.powerMeter + (isPerfect ? 30 : 20),
              );

              if (isPlayer) {
                gameAudio.playCoinPickup();
                if (isPerfect) {
                  triggerCallout(
                    runner.streak >= 3
                      ? `PERFECT x${runner.streak}! +${pts}`
                      : `PERFECT JUMP! +${pts}`,
                    'gold',
                  );
                } else {
                  triggerCallout(`CLEAN JUMP! +${pts}`, 'cyan');
                }
                crowdExcitementRef.current = Math.min(
                  1,
                  crowdExcitementRef.current + 0.25,
                );
              }
            } else if (runner.surgeTimer > 0) {
              // SURGE SMASHES RIGHT THROUGH HURDLE!
              h.knocked = true;
              h.knockVel = 9.0;
              runner.score += 120;
              particlesRef.current?.emitImpact(h.x, h.height, h.z, '#38bdf8', 14);
              if (isPlayer) {
                gameAudio.playJumpLandingThud();
                triggerCallout('SURGE SMASH! +120', 'cyan');
              }
            } else {
              // HURDLE CLIPPED -> KNOCK OVER + STUMBLE OR FALL!
              h.knocked = true;
              h.knockVel = 7.5;
              runner.streak = 0;
              particlesRef.current?.emitImpact(h.x, h.height, h.z, '#ef4444', 16);

              if (runner.y < 0.42) {
                // Hard low collision -> full fall + get-up recovery
                runner.fallTimer = isPlayer && extraAssist ? 0.36 : 0.48;
                runner.getupTimer = isPlayer && extraAssist ? 0.34 : 0.42;
                runner.speed *= 0.24;
              } else {
                // Glancing top clip -> dramatic stumble recovery
                runner.stumbleTimer = isPlayer && extraAssist ? 0.55 : 0.78;
                runner.speed *= 0.52;
              }

              if (isPlayer) {
                gameAudio.playErrorBuzz();
                gameAudio.playJumpLandingThud();
                sim.shakeTimer = 0.22;
                sim.shakeIntensity = 0.32;
                triggerCallout(
                  runner.fallTimer > 0 ? 'TUMBLE!' : 'STUMBLE!',
                  'red',
                );
              }
            }
          }
        }

        // Determine expressive animation state
        let nextAnim: AthleteAnimState = 'run';
        if (runner.fallTimer > 0) nextAnim = 'fall';
        else if (runner.getupTimer > 0) nextAnim = 'getup';
        else if (runner.pushedTimer > 0) nextAnim = 'pushed';
        else if (runner.pushTimer > 0) nextAnim = 'push';
        else if (!runner.grounded) {
          nextAnim = runner.vy > 1.5 ? 'jump' : 'hurdle';
        } else if (runner.stumbleTimer > 0) nextAnim = 'stumble';
        else if (runner.landTimer > 0) nextAnim = 'land';
        else if (runner.speed < baseSpeed * 0.78) nextAnim = 'accel';
        else nextAnim = 'run';

        if (nextAnim !== runner.animState) {
          runner.animState = nextAnim;
          runner.stateTime = 0;
        }
      };

      // --- RIVAL AI BRAIN ---
      // 1. Scan next hurdle ahead of rival
      let nextHurdleDist = 999;
      let nextHurdleBlocking = false;
      for (let i = 0; i < hurdles.length; i++) {
        const h = hurdles[i];
        const ds = h.s - r.s;
        if (ds > 0 && ds < 16) {
          if (Math.abs(h.lat - r.lat) < h.width * 0.55 && ds < nextHurdleDist) {
            nextHurdleDist = ds;
            nextHurdleBlocking = true;
          }
        }
      }

      // 2. Lane weaving & tactical overtaking
      r.aiLaneTimer -= dt;
      if (r.aiLaneTimer <= 0) {
        r.aiLaneTimer = 1.1 + Math.random() * 1.1;
        // Prefer lane slightly away from player or aiming for an open hurdle gap
        let bestLane =
          LANE_CENTERS[Math.floor(Math.random() * LANE_CENTERS.length)];
        // Check if an upcoming row has an open lane
        for (let i = 0; i < hurdles.length; i++) {
          const ds = hurdles[i].s - r.s;
          if (ds > 6 && ds < 22) {
            const rowS = hurdles[i].s;
            const occupied = new Set<number>();
            for (let j = 0; j < hurdles.length; j++) {
              if (Math.abs(hurdles[j].s - rowS) < 0.5) {
                occupied.add(hurdles[j].lat);
              }
            }
            for (const lc of LANE_CENTERS) {
              if (!occupied.has(lc)) {
                bestLane = lc;
                break;
              }
            }
            break;
          }
        }
        r.aiTargetLat = bestLane;
      }

      const aiSteer = THREE.MathUtils.clamp(
        (r.aiTargetLat - r.lat) * 0.9,
        -1,
        1,
      );

      // 3. Rival jump decision with realistic heat-scaled skill
      let aiWantsJump = false;
      if (
        nextHurdleBlocking &&
        nextHurdleDist < 3.6 &&
        nextHurdleDist > 1.2 &&
        r.grounded
      ) {
        if (Math.random() < heat.rivalJumpSkill * 0.55 + 0.45) {
          aiWantsJump = true;
        }
      }

      // 4. Rival Surge when charged
      if (
        r.powerMeter >= 82 &&
        r.surgeTimer <= 0 &&
        r.fallTimer <= 0 &&
        r.getupTimer <= 0
      ) {
        r.surgeTimer = surgeDur * 0.72;
      }

      // 5. Rival occasional shove if racing neck-and-neck
      if (inShoveRange && r.pushCooldown <= 0) {
        r.aiCloseTimer += dt;
        if (r.aiCloseTimer > (extraAssist ? 1.65 : 1.05)) {
          r.aiCloseTimer = 0;
          r.pushCooldown = 2.4;
          if (Math.random() < heat.rivalShoveChance * (extraAssist ? 0.5 : 1.0)) {
            const dir = p.lat >= r.lat ? 1 : -1;
            r.pushTimer = 0.25;
            r.pushDir = dir;
            p.pushDir = dir;
            p.latVel = dir * 5.2;
            p.pushedTimer = 0.2;
            p.stumbleTimer = extraAssist ? 0.45 : 0.68;
            p.speed *= 0.62;
            sim.shakeTimer = 0.18;
            sim.shakeIntensity = 0.22;
            gameAudio.playMeleePunch();
            triggerCallout('SHOVED BY RIVAL!', 'red');
            sampleTrack(p.s, p.lat, _playerSample);
            particlesRef.current?.emitImpact(
              _playerSample.x,
              1.1,
              _playerSample.z,
              '#fb923c',
              12,
            );
          }
        }
      } else {
        r.aiCloseTimer = Math.max(0, r.aiCloseTimer - dt);
      }

      // Dynamic slight rubber-banding to keep races tense and dramatic
      const gap = p.s - r.s; // positive = player leading
      let rivalSpeedMult = heat.rivalSpeedMult * (extraAssist ? 0.88 : 1.0);
      if (gap > 14) rivalSpeedMult += 0.05;
      else if (gap < -16) rivalSpeedMult -= 0.055;

      // Step both runners
      stepRunner(p, true, p.steerSmoothed, p.jumpBufferTimer > 0, 1.0);
      const phoneTwo = multiplayer ? window.HurdleControllers?.get(2) : null;
      if (multiplayer && phoneTwo) {
        const steerTwo = (phoneTwo.right ? 1 : 0) - (phoneTwo.left ? 1 : 0);
        const jumpTwo = phoneTwo.jump && !sim.prevRivalJump;
        sim.prevRivalJump = Boolean(phoneTwo.jump);
        if (phoneTwo.surge && r.powerMeter >= 82 && r.surgeTimer <= 0) r.surgeTimer = surgeDur;
        if (phoneTwo.push && !sim.prevRivalPush && inShoveRange && r.pushCooldown <= 0) {
          r.pushCooldown = 2.4;
          r.pushTimer = 0.25;
          const dir = p.lat >= r.lat ? 1 : -1;
          r.pushDir = dir;
          p.pushDir = dir;
          p.latVel = dir * 5.2;
          p.pushedTimer = 0.2;
          p.stumbleTimer = 0.68;
          p.speed *= 0.62;
        }
        sim.prevRivalPush = Boolean(phoneTwo.push);
        stepRunner(r, false, steerTwo, jumpTwo, 1.0);
      } else if (multiplayer) {
        stepRunner(r, false, 0, false, 1.0);
      } else {
        stepRunner(r, false, aiSteer, aiWantsJump, rivalSpeedMult);
      }

      // Soft physical body-to-body lateral separation so runners never phase through each other
      if (Math.abs(p.s - r.s) < 1.05 && Math.abs(p.y - r.y) < 1.2) {
        const dLat = p.lat - r.lat;
        const minSep = 1.05;
        if (Math.abs(dLat) < minSep) {
          const pushSign = dLat >= 0 ? 1 : -1;
          const overlap = (minSep - Math.abs(dLat)) * 0.5;
          p.lat = THREE.MathUtils.clamp(
            p.lat + pushSign * overlap,
            -RUNNER_MAX_LAT,
            RUNNER_MAX_LAT,
          );
          r.lat = THREE.MathUtils.clamp(
            r.lat - pushSign * overlap,
            -RUNNER_MAX_LAT,
            RUNNER_MAX_LAT,
          );
        }
      }

      // --- FINISH LINE DETECTION ---
      if (p.s >= raceLength || r.s >= raceLength) {
        sim.raceFinished = true;
        sim.finishDelayTimer = 1.15;
        sim.winner = p.s >= r.s ? 'player' : 'rival';
        crowdExcitementRef.current = 1.0;

        sampleTrack(raceLength, 0, _playerSample);
        particlesRef.current?.emitConfetti(
          _playerSample.x,
          0.8,
          _playerSample.z,
          44,
        );

        if (sim.winner === 'player') {
          const leadBonus = Math.max(0, Math.round((p.s - r.s) * 25));
          const heatWinBonus = 500 * level + leadBonus;
          p.score += heatWinBonus;
          p.animState = 'victory';
          r.animState = 'defeat';
          triggerCallout(`1ST PLACE! +${heatWinBonus}`, 'gold');
          if (level >= TOTAL_LEVELS) {
            gameAudio.playVictoryFanfare();
          } else {
            gameAudio.playLevelUpStinger();
          }
        } else {
          p.animState = 'defeat';
          r.animState = 'victory';
          triggerCallout('RIVAL WINS HEAT!', 'red');
          gameAudio.playDefeatMotif();
        }
      }
    } else if (sim.raceFinished) {
      // Celebration slowdown past finish arch before showing Level Complete / Victory / Game Over
      p.speed = approach(p.speed, 0, 4.5, dt);
      r.speed = approach(r.speed, 0, 4.5, dt);
      p.s += p.speed * dt;
      r.s += r.speed * dt;
      p.y = approach(p.y, 0, 12, dt);
      r.y = approach(r.y, 0, 12, dt);

      sim.finishDelayTimer -= dt;
      if (sim.finishDelayTimer <= 0 && gameStateRef.current.status === 'PLAYING') {
        const totalScore = sim.scoreBase + p.score;
        if (sim.winner === 'player') {
          const nextStatus =
            level >= TOTAL_LEVELS ? 'VICTORY' : 'LEVEL_COMPLETE';
          setGameState((prev) => ({
            ...prev,
            score: totalScore,
            status: nextStatus,
          }));
        } else {
          setGameState((prev) => ({
            ...prev,
            score: totalScore,
            status: 'GAME_OVER',
          }));
        }
      }
    }

    // --- 3. APPLY TRANSFORMS IMPERATIVELY TO 3D GROUPS & DROP SHADOWS ---
    sampleTrack(p.s, p.lat, _playerSample);
    sampleTrack(r.s, r.lat, _rivalSample);

    if (playerGroupRef.current) {
      playerGroupRef.current.position.set(
        _playerSample.x,
        p.y,
        _playerSample.z,
      );
      playerGroupRef.current.rotation.y = _playerSample.rotY;
    }
    if (rivalGroupRef.current) {
      rivalGroupRef.current.position.set(_rivalSample.x, r.y, _rivalSample.z);
      rivalGroupRef.current.rotation.y = _rivalSample.rotY;
    }

    if (playerShadowRef.current) {
      playerShadowRef.current.position.set(
        _playerSample.x,
        0.032,
        _playerSample.z,
      );
      const sScale = Math.max(0.42, 1.0 - p.y * 0.24);
      playerShadowRef.current.scale.set(sScale, sScale, 1);
    }
    if (rivalShadowRef.current) {
      rivalShadowRef.current.position.set(
        _rivalSample.x,
        0.032,
        _rivalSample.z,
      );
      const sScale = Math.max(0.42, 1.0 - r.y * 0.24);
      rivalShadowRef.current.scale.set(sScale, sScale, 1);
    }

    // Pulsing Shove-Ready ring beneath rival when within shoulder range
    if (shoveRingRef.current) {
      shoveRingRef.current.visible = inShoveRange;
      if (inShoveRange) {
        const pulse = 1.0 + Math.sin(clock.getElapsedTime() * 14) * 0.14;
        shoveRingRef.current.position.set(_rivalSample.x, 0.04, _rivalSample.z);
        shoveRingRef.current.scale.set(pulse, pulse, 1);
      }
    }

    syncAnimData(p, playerAnimRef.current, baseSpeed);
    syncAnimData(r, rivalAnimRef.current, baseSpeed);

    // --- 4. SMOOTH RESPONSIVE THIRD-PERSON CHASE CAMERA ---
    const aspect = size.width / Math.max(1, size.height);
    const portraitScale =
      aspect < 1 ? Math.min(1.42, 1 / Math.sqrt(Math.max(aspect, 0.45))) : 1.0;

    if (camera instanceof THREE.PerspectiveCamera) {
      const baseFov = getConfig('fov');
      const portraitFov =
        aspect < 1
          ? Math.min(80, baseFov / Math.pow(Math.max(aspect, 0.45), 0.42))
          : baseFov;
      const surgeFovAdd = p.surgeTimer > 0 ? 9 : 0;
      const targetFov = portraitFov + surgeFovAdd;
      if (Math.abs(camera.fov - targetFov) > 0.1) {
        camera.fov = approach(camera.fov, targetFov, 7, dt);
        camera.updateProjectionMatrix();
      }
    }

    const camDist = getConfig('cameraZ') * portraitScale;
    const camHeight = getConfig('cameraY') * (aspect < 1 ? 1.15 : 1.0);

    // Center camera slightly toward track midline so curved upcoming hurdles & rival stay visible
    const camCenterLat = p.lat * 0.62;
    sampleTrack(Math.max(0, p.s - camDist * 0.05), camCenterLat, _rivalSample);

    _camDesired.set(
      _rivalSample.x - _playerSample.tx * camDist,
      camHeight + p.y * 0.35,
      _rivalSample.z - _playerSample.tz * camDist,
    );

    if (sim.shakeTimer > 0) {
      sim.shakeTimer = Math.max(0, sim.shakeTimer - dt);
      const amp = sim.shakeIntensity * (sim.shakeTimer / 0.22);
      _camDesired.x += (Math.random() - 0.5) * amp;
      _camDesired.y += (Math.random() - 0.5) * amp;
    }

    camera.position.lerp(_camDesired, Math.min(1, dt * 8.5));
    // Look ahead down the curved track so runner sits prominently in lower-middle of screen
    sampleTrack(p.s + 11, p.lat * 0.45, _rivalSample);
    _camLookAt.set(_rivalSample.x, 1.45 + p.y * 0.25, _rivalSample.z);
    camera.lookAt(_camLookAt);
    if (multiplayer && rivalCameraRef.current) {
      const rivalCam = rivalCameraRef.current;
      const rivalTrack = createTrackSample();
      sampleTrack(r.s, r.lat * 0.62, rivalTrack);
      const behind = Math.max(5, camDist);
      rivalCam.position.set(
        rivalTrack.x - rivalTrack.tx * behind,
        camHeight + r.y * 0.35,
        rivalTrack.z - rivalTrack.tz * behind,
      );
      const ahead = createTrackSample();
      sampleTrack(r.s + 11, r.lat * 0.45, ahead);
      rivalCam.lookAt(ahead.x, 1.45 + r.y * 0.25, ahead.z);
    }

    // --- 5. THROTTLED HUD SNAPSHOT UPDATE (~15 Hz) ---
    sim.hudTimer += dt;
    if (sim.hudTimer >= 0.066) {
      sim.hudTimer = 0;
      let countdownLabel = '';
      if (!sim.raceStarted) {
        const tick = Math.ceil(sim.countdownTimer / 0.6);
        countdownLabel = tick >= 1 ? String(Math.min(3, tick)) : '1';
      } else if (sim.goBannerTimer > 0) {
        countdownLabel = 'GO!';
      }

      const playerStatusTag =
        p.surgeTimer > 0
          ? 'SURGE!'
          : p.fallTimer > 0 || p.getupTimer > 0
            ? 'RECOVERING'
            : p.stumbleTimer > 0
              ? 'STUMBLE!'
              : '';

      const rivalStatusTag =
        r.surgeTimer > 0
          ? 'SURGE!'
          : r.fallTimer > 0 || r.getupTimer > 0
            ? 'DOWN!'
            : r.stumbleTimer > 0
              ? 'STUMBLE!'
              : '';

      onHudUpdate({
        playerId: selectedAthlete,
        rivalId: rivalAthlete,
        playerProgress: THREE.MathUtils.clamp(p.s / raceLength, 0, 1),
        rivalProgress: THREE.MathUtils.clamp(r.s / raceLength, 0, 1),
        playerScore: sim.scoreBase + p.score,
        rivalScore: r.score,
        powerMeter: p.powerMeter,
        surgeActive: p.surgeTimer > 0,
        surgeReady: p.powerMeter >= 50 && p.surgeTimer <= 0,
        shoveReady: inShoveRange && p.pushCooldown <= 0,
        leadMeters: p.s - r.s,
        rank: p.s >= r.s ? 1 : 2,
        streak: p.streak,
        countdownLabel,
        calloutText: sim.calloutText,
        calloutTone: sim.calloutTone,
        calloutId: sim.calloutId,
        heatName: heat.name,
        playerStatusTag,
        rivalStatusTag,
      });
    }
  });

  return (
    <group>
      {/* Daytime Cerulean Sky & Atmospheric Horizon Fog */}
      <color attach="background" args={[getConfig('backgroundColor')]} />
      <fog attach="fog" args={['#a7dcff', 75, 225]} />

      {/* Full 3D Cartoon Athletics Stadium */}
      <StadiumEnvironment
        raceLength={raceLength}
        excitementRef={crowdExcitementRef}
        paused={isPaused}
      />

      {/* Striped Hurdles along the curved track */}
      <HurdleField hurdles={hurdles} paused={isPaused} />

      {/* Crisp Ground Drop Shadows beneath runners (fairness jump-height gauge) */}
      <mesh ref={playerShadowRef} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.52, 20]} />
        <meshBasicMaterial
          color="#0f172a"
          transparent
          opacity={0.36}
          depthWrite={false}
        />
      </mesh>
      <mesh ref={rivalShadowRef} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.52, 20]} />
        <meshBasicMaterial
          color="#0f172a"
          transparent
          opacity={0.32}
          depthWrite={false}
        />
      </mesh>

      {/* Shove-Ready pulsing target ring when side-by-side with rival */}
      <mesh ref={shoveRingRef} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <ringGeometry args={[0.62, 0.88, 24]} />
        <meshBasicMaterial
          color="#fb923c"
          transparent
          opacity={0.85}
          depthWrite={false}
        />
      </mesh>

      {/* Playable Cartoon Athlete (John or Mary) */}
      <AthleteCharacter
        ref={playerGroupRef}
        athlete={selectedAthlete}
        animRef={playerAnimRef}
        isPlayer
      />

      {/* AI Rival Cartoon Athlete */}
      <AthleteCharacter
        ref={rivalGroupRef}
        athlete={rivalAthlete}
        animRef={rivalAnimRef}
        isPlayer={false}
      />

      {/* Pooled Dust, Shove Starburst, Surge Streaks & Victory Confetti */}
      <ParticleSystem ref={particlesRef} paused={isPaused} />
    </group>
  );
}

function canCreateWebGLContext(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const probeCanvas = document.createElement('canvas');
    probeCanvas.width = 1;
    probeCanvas.height = 1;
    const gl = probeCanvas.getContext('webgl2', {powerPreference: 'low-power'});
    if (!gl) return false;
    // Do not explicitly lose the probe context: some Android TV GPU drivers
    // invalidate the active Three.js context as well.
    // Let the browser release the probe naturally.
    return true;
  } catch {
    return false;
  }
}

function WebGlUnavailableFallback() {
  return (
    <div
      role="alert"
      className="w-full h-full flex items-center justify-center bg-slate-950 text-slate-200 p-6 text-center text-sm">
      3D graphics unavailable on this device or browser tab.
    </div>
  );
}

const WEBGL_CONTEXT_ERROR_RE = /webgl2? context/i;

class CanvasErrorBoundary extends Component<
  {children: React.ReactNode},
  {error: Error | null}
> {
  state: {error: Error | null} = {error: null};

  static getDerivedStateFromError(error: Error) {
    return {error};
  }

  componentDidCatch(error: Error) {
    if (WEBGL_CONTEXT_ERROR_RE.test(error?.message ?? '')) {
      console.error(error);
    }
  }

  render() {
    if (this.state.error) {
      if (!WEBGL_CONTEXT_ERROR_RE.test(this.state.error.message ?? '')) {
        throw this.state.error;
      }
      return <WebGlUnavailableFallback />;
    }
    return this.props.children;
  }
}

const TvCameraMarker = () => {
  const {camera, scene} = useThree();
  useEffect(() => {
    const geometry = new THREE.BoxGeometry(0.65, 0.65, 0.65);
    const material = new THREE.MeshBasicMaterial({color: 0xff00ff, depthTest: false, depthWrite: false});
    const marker = new THREE.Mesh(geometry, material);
    marker.position.set(0, 0, -2);
    marker.renderOrder = 10000;
    camera.add(marker);
    scene.add(camera);
    console.info('[HurdleRivals] TV camera marker attached');
    return () => { camera.remove(marker); geometry.dispose(); material.dispose(); };
  }, [camera, scene]);
  return null;
};

export function Game({
  gameKey,
  gameState,
  setGameState,
  gameStateRef,
  externalInputRef,
  touchRef,
  assistOnRef,
  selectedAthlete,
  isGameMenuOpen,
  isHowToPlayOpen,
  onToggleMenu,
  onHudUpdate,
  multiplayer = false,
}: {
  gameKey: number;
  gameState: GameState;
  setGameState: React.Dispatch<React.SetStateAction<GameState>>;
  gameStateRef: MutableRefObject<GameState>;
  externalInputRef: MutableRefObject<InputSnapshot>;
  touchRef: MutableRefObject<TouchState>;
  assistOnRef: MutableRefObject<boolean>;
  selectedAthlete: AthleteId;
  isGameMenuOpen: boolean;
  isHowToPlayOpen: boolean;
  onToggleMenu: () => void;
  onHudUpdate: (hud: RaceHudSnapshot) => void;
  multiplayer?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rivalCameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  // CRITICAL: Keep useInput bound here so keyboard stays active every frame on every device
  const inputRef = useInput(containerRef, {enabled: true, externalInputRef});
  const [webGlAvailable, setWebGlAvailable] = useState(() =>
    typeof window !== 'undefined' && 'AndroidBridge' in window
      ? true // Avoid a second WebGL context on memory-constrained Android TV devices.
      : canCreateWebGLContext(),
  );
  // Android TV WebView has limited GPU bandwidth and can show an empty scene
  // when the multisampled post-processing framebuffer fails.
  const isAndroidTv = typeof window !== 'undefined' && 'AndroidBridge' in window;

  const isPaused =
    gameState.status !== 'PLAYING' || isGameMenuOpen || isHowToPlayOpen;

  const createGlRenderer = useCallback(
    (defaultProps: Record<string, unknown>) => {
      try {
        const context =
          !defaultProps.context &&
          defaultProps.canvas instanceof HTMLCanvasElement
            ? (defaultProps.canvas.getContext('webgl2', {
                alpha: false,
                antialias: false,
                powerPreference: 'default',
                preserveDrawingBuffer: true,
              }) ?? undefined)
            : undefined;
        console.info('[HurdleRivals] Creating main Three.js renderer');
        const renderer = new THREE.WebGLRenderer({
          ...defaultProps,
          ...(context ? {context} : {}),
          alpha: false,
          antialias: false,
          powerPreference: 'default',
          preserveDrawingBuffer: false,
        });
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.08;
        return renderer;
      } catch (err) {
        console.error(err);
        setWebGlAvailable(false);
        return new Promise<never>(() => {});
      }
    },
    [],
  );

  return (
    <div ref={containerRef} className="w-full h-full canvas-wrapper">
      {webGlAvailable ? (
        <CanvasErrorBoundary>
          <Canvas
            shadows={!isAndroidTv}
            onCreated={({gl}) => {
              const canvas = gl.domElement;
              console.info('[HurdleRivals] Main renderer ready', canvas.width, canvas.height, gl.capabilities.isWebGL2);
              if (isAndroidTv) {
                const wrapper = containerRef.current;
                const canvases = Array.from(document.querySelectorAll('canvas'));
                console.info('[HurdleRivals] Canvas DOM before repair', JSON.stringify({
                  connected:canvas.isConnected,
                  parent:canvas.parentElement?.tagName ?? null,
                  parentClass:canvas.parentElement?.className ?? null,
                  canvasCount:canvases.length,
                  canvasMatchesDom:canvases.includes(canvas),
                  wrapperRect:wrapper?.getBoundingClientRect().toJSON() ?? null,
                }));
                if (wrapper && !canvas.isConnected) {
                  // React Three Fiber may initialize its renderer with a detached
                  // canvas on Android WebView. Mount that exact GPU-backed canvas.
                  canvas.style.cssText = 'display:block;position:absolute;inset:0;width:100%;height:100%;';
                  wrapper.style.position = 'relative';
                  wrapper.appendChild(canvas);
                  console.info('[HurdleRivals] Reattached GPU canvas', JSON.stringify({
                    connected:canvas.isConnected,
                    rect:canvas.getBoundingClientRect().toJSON(),
                  }));
                }
              }
              if (isAndroidTv) {
                const checkPixels = () => {
                  try {
                    const ctx = gl.getContext();
                    const pixels = new Uint8Array(4);
                    const positions = [[0.5,0.5],[0.25,0.5],[0.75,0.5],[0.5,0.25]];
                    const samples = positions.map(([x,y]) => {
                      ctx.readPixels(Math.floor(canvas.width*x), Math.floor(canvas.height*y), 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, pixels);
                      return Array.from(pixels);
                    });
                    console.info('[HurdleRivals] TV framebuffer pixels', JSON.stringify({samples, glError:ctx.getError(), canvasRect:canvas.getBoundingClientRect().toJSON(), css:{display:getComputedStyle(canvas).display,opacity:getComputedStyle(canvas).opacity,visibility:getComputedStyle(canvas).visibility}}));
                  } catch (e) {console.error('[HurdleRivals] Framebuffer diagnostic failed',e);}
                };
                setTimeout(checkPixels, 6500);
              }
              canvas.addEventListener('webglcontextlost', (event) => {
                event.preventDefault();
                console.error('[HurdleRivals] WebGL context lost on Android TV');
              });
              canvas.addEventListener('webglcontextrestored', () => {
                console.info('[HurdleRivals] WebGL context restored');
              });
            }}
            dpr={isAndroidTv ? 1 : [1, 1.25]}
            camera={INITIAL_CAMERA_CONFIG}
            gl={createGlRenderer}>
            {isAndroidTv && <TvCameraMarker />}
            {/* TV diagnostic: if this bright cube is visible, WebGL drawing works independently of Rapier. */}
            {isAndroidTv && <mesh position={[46, 3.6, 38]}><boxGeometry args={[3, 3, 3]} /><meshBasicMaterial color="#ff00ff" depthTest={false} /></mesh>}
            <Suspense fallback={null}>
              {/* Physically-scaled Bright Daytime Stadium Lighting Rig */}
              <ambientLight
                color={getConfig('ambientColor')}
                intensity={getConfig('ambientIntensity')}
              />
              <SunLight />
              <hemisphereLight
                color={getConfig('hemiSkyColor')}
                groundColor={getConfig('hemiGroundColor')}
                intensity={getConfig('hemiIntensity')}
              />

              <Physics
                gravity={[0, getConfig('gravity'), 0]}
                paused={isPaused}
                timeStep={1 / 60}
                interpolate={false}>
                <RaceScene
                  key={gameKey}
                  gameState={gameState}
                  setGameState={setGameState}
                  gameStateRef={gameStateRef}
                  inputRef={inputRef}
                  touchRef={touchRef}
                  assistOnRef={assistOnRef}
                  selectedAthlete={selectedAthlete}
                  isPaused={isPaused}
                  onToggleMenu={onToggleMenu}
                  onHudUpdate={onHudUpdate}
                  multiplayer={multiplayer}
                  rivalCameraRef={rivalCameraRef}
                />
              </Physics>

              {!multiplayer && !isAndroidTv && <EffectComposer multisampling={4}>
                <Bloom
                  luminanceThreshold={1.15}
                  luminanceSmoothing={0.85}
                  intensity={0.35}
                  mipmapBlur
                />
              </EffectComposer>}
              {multiplayer && <SplitScreenRenderer rivalCameraRef={rivalCameraRef} />}
            </Suspense>
          </Canvas>
        </CanvasErrorBoundary>
      ) : (
        <WebGlUnavailableFallback />
      )}
    </div>
  );
}
