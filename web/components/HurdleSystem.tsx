import {useFrame} from '@react-three/fiber';
import React, {useMemo, useRef} from 'react';
import * as THREE from 'three';
import {HEATS, getConfig} from '../constants';
import {
  LANE_CENTERS,
  LANE_WIDTH,
  createTrackSample,
  sampleTrack,
} from '../trackMath';
import {createSeededRandom} from '../utils';

export interface HurdleData {
  id: number;
  s: number;
  lat: number;
  width: number;
  height: number;
  x: number;
  z: number;
  rotY: number;
  // Runtime mutable state
  knocked: boolean;
  knockAngle: number;
  knockVel: number;
  playerEvaluated: boolean;
  rivalEvaluated: boolean;
}

/** Generates deterministic, fair hurdle patterns along the curved track for a given Heat. */
export function generateHeatHurdles(
  level: number,
  raceLength: number,
): HurdleData[] {
  const heat = HEATS[Math.min(HEATS.length - 1, Math.max(0, level - 1))];
  const rng = createSeededRandom(1013 * level + 77);
  const hurdleHeight = getConfig('hurdleHeight');
  const sample = createTrackSample();

  const startS = 22;
  const endS = raceLength - 18;
  const rowCount = heat.hurdleRows;
  const spacing = (endS - startS) / Math.max(1, rowCount - 1);

  const hurdles: HurdleData[] = [];
  let idCounter = 1;

  for (let row = 0; row < rowCount; row++) {
    const rowS = startS + row * spacing;
    const isFullWall =
      row === 0 || row === rowCount - 1 || rng() > heat.doubleHurdleRate;

    if (isFullWall) {
      // Classic athletics full-track hurdle row across all 4 lanes
      for (let lane = 0; lane < LANE_CENTERS.length; lane++) {
        const lat = LANE_CENTERS[lane];
        sampleTrack(rowS, lat, sample);
        hurdles.push({
          id: idCounter++,
          s: rowS,
          lat,
          width: LANE_WIDTH * 0.88,
          height: hurdleHeight,
          x: sample.x,
          z: sample.z,
          rotY: sample.rotY,
          knocked: false,
          knockAngle: 0,
          knockVel: 0,
          playerEvaluated: false,
          rivalEvaluated: false,
        });
      }
    } else {
      // Staggered tactical hurdle row: 3 lanes have hurdles, 1 open sprint gap!
      const openLane = Math.floor(rng() * LANE_CENTERS.length);
      for (let lane = 0; lane < LANE_CENTERS.length; lane++) {
        if (lane === openLane) continue;
        const lat = LANE_CENTERS[lane];
        sampleTrack(rowS, lat, sample);
        hurdles.push({
          id: idCounter++,
          s: rowS,
          lat,
          width: LANE_WIDTH * 0.88,
          height: hurdleHeight,
          x: sample.x,
          z: sample.z,
          rotY: sample.rotY,
          knocked: false,
          knockAngle: 0,
          knockVel: 0,
          playerEvaluated: false,
          rivalEvaluated: false,
        });
      }
    }
  }

  return hurdles;
}

/** Single cartoon athletics hurdle with striped top crossbar & knock-over animation. */
function HurdleItem({
  hurdle,
  stripeTex,
  paused,
}: {
  hurdle: HurdleData;
  stripeTex: THREE.CanvasTexture;
  paused: boolean;
  key?: React.Key;
}) {
  const pivotRef = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    if (paused) return;
    const pivot = pivotRef.current;
    if (!pivot) return;
    if (hurdle.knocked && hurdle.knockAngle > -Math.PI * 0.48) {
      const dt = Math.min(delta, 0.08);
      hurdle.knockVel += 14 * dt;
      hurdle.knockAngle = Math.max(
        -Math.PI * 0.48,
        hurdle.knockAngle - hurdle.knockVel * dt,
      );
      pivot.rotation.x = hurdle.knockAngle;
    } else if (!hurdle.knocked && pivot.rotation.x !== 0) {
      pivot.rotation.x = 0;
    }
  });

  const halfW = hurdle.width * 0.46;
  const h = hurdle.height;

  return (
    <group position={[hurdle.x, 0, hurdle.z]} rotation={[0, hurdle.rotY, 0]}>
      {/* Subtle golden-white takeoff cue strip 2.2m ahead (+Z is behind hurdle toward approaching runner) */}
      <mesh position={[0, 0.028, 2.2]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[hurdle.width * 0.92, 0.34]} />
        <meshBasicMaterial
          color="#fef08a"
          transparent
          opacity={0.34}
          depthWrite={false}
        />
      </mesh>

      {/* Articulated hurdle body pivoting at base when knocked forward (-Z) */}
      <group ref={pivotRef}>
        {/* Left & Right Weighted L-Feet resting on track */}
        <mesh position={[-halfW, 0.045, 0.28]} castShadow>
          <boxGeometry args={[0.11, 0.08, 0.72]} />
          <meshStandardMaterial color="#1d4ed8" roughness={0.45} />
        </mesh>
        <mesh position={[halfW, 0.045, 0.28]} castShadow>
          <boxGeometry args={[0.11, 0.08, 0.72]} />
          <meshStandardMaterial color="#1d4ed8" roughness={0.45} />
        </mesh>

        {/* Left & Right Upright Posts */}
        <mesh position={[-halfW, h * 0.48, 0]} castShadow>
          <boxGeometry args={[0.09, h * 0.94, 0.09]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.4} />
        </mesh>
        <mesh position={[halfW, h * 0.48, 0]} castShadow>
          <boxGeometry args={[0.09, h * 0.94, 0.09]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.4} />
        </mesh>

        {/* Lower Stabilizer Cross-tube */}
        <mesh position={[0, 0.22, 0.02]}>
          <boxGeometry args={[hurdle.width * 0.92, 0.055, 0.055]} />
          <meshStandardMaterial color="#2563eb" roughness={0.45} />
        </mesh>

        {/* High-Visibility Red-and-White Striped Top Crossbar */}
        <mesh position={[0, h - 0.07, 0]} castShadow>
          <boxGeometry args={[hurdle.width, 0.16, 0.08]} />
          <meshStandardMaterial map={stripeTex} roughness={0.38} />
        </mesh>
      </group>
    </group>
  );
}

export const HurdleField = React.memo(function HurdleField({
  hurdles,
  paused,
}: {
  hurdles: HurdleData[];
  paused: boolean;
}) {
  const stripeTex = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = '#ef4444';
    const stripes = 8;
    const sw = 256 / stripes;
    for (let i = 0; i < stripes; i += 2) {
      ctx.fillRect(i * sw, 0, sw, 64);
    }
    // Crisp dark top edge trim for visibility against bright orange track
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 256, 6);
    ctx.fillRect(0, 58, 256, 6);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }, []);

  return (
    <group>
      {hurdles.map((h) => (
        <HurdleItem key={h.id} hurdle={h} stripeTex={stripeTex} paused={paused} />
      ))}
    </group>
  );
});
