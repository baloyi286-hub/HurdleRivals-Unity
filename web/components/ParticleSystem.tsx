import {useFrame} from '@react-three/fiber';
import React, {forwardRef, useImperativeHandle, useMemo, useRef} from 'react';
import * as THREE from 'three';

export interface ParticlePoolApi {
  emitDust: (x: number, y: number, z: number, count?: number, burst?: boolean) => void;
  emitImpact: (
    x: number,
    y: number,
    z: number,
    colorHex: string,
    count?: number,
  ) => void;
  emitSurgeStreak: (
    x: number,
    y: number,
    z: number,
    tx: number,
    tz: number,
  ) => void;
  emitConfetti: (x: number, y: number, z: number, count?: number) => void;
}

interface PooledParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  gravity: number;
  rot: number;
  vRot: number;
  color: THREE.Color;
}

const MAX_PARTICLES = 220;
const _pDummy = new THREE.Object3D();
const _hiddenMatrix = new THREE.Matrix4().makeScale(0, 0, 0);

/**
 * Allocation-free InstancedMesh particle engine for footstep dust, landing puffs,
 * shove starbursts, hurdle splinters, surge wind streaks, and victory confetti.
 */
export const ParticleSystem = forwardRef<ParticlePoolApi, {paused: boolean}>(
  function ParticleSystem({paused}, ref) {
    const meshRef = useRef<THREE.InstancedMesh>(null);
    const cursorRef = useRef(0);

    const pool = useMemo<PooledParticle[]>(
      () =>
        Array.from({length: MAX_PARTICLES}, () => ({
          active: false,
          x: 0,
          y: -50,
          z: 0,
          vx: 0,
          vy: 0,
          vz: 0,
          life: 0,
          maxLife: 0.5,
          size: 0.15,
          gravity: 0,
          rot: 0,
          vRot: 0,
          color: new THREE.Color('#ffffff'),
        })),
      [],
    );

    const spawnOne = (
      x: number,
      y: number,
      z: number,
      vx: number,
      vy: number,
      vz: number,
      maxLife: number,
      size: number,
      gravity: number,
      colorHex: string,
    ) => {
      const idx = cursorRef.current;
      cursorRef.current = (idx + 1) % MAX_PARTICLES;
      const p = pool[idx];
      p.active = true;
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = vx;
      p.vy = vy;
      p.vz = vz;
      p.life = maxLife;
      p.maxLife = maxLife;
      p.size = size;
      p.gravity = gravity;
      p.rot = Math.random() * Math.PI * 2;
      p.vRot = (Math.random() - 0.5) * 10;
      p.color.set(colorHex);
      if (meshRef.current) {
        meshRef.current.setColorAt(idx, p.color);
        if (meshRef.current.instanceColor) {
          meshRef.current.instanceColor.needsUpdate = true;
        }
      }
    };

    useImperativeHandle(
      ref,
      () => ({
        emitDust(x, y, z, count = 4, burst = false) {
          for (let i = 0; i < count; i++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = burst ? 1.8 + Math.random() * 2.5 : 0.4 + Math.random() * 1.1;
            spawnOne(
              x + (Math.random() - 0.5) * 0.35,
              y + 0.08,
              z + (Math.random() - 0.5) * 0.35,
              Math.cos(ang) * spd,
              (burst ? 1.4 : 0.7) + Math.random() * 1.1,
              Math.sin(ang) * spd,
              0.35 + Math.random() * 0.25,
              burst ? 0.22 + Math.random() * 0.14 : 0.14 + Math.random() * 0.1,
              -2.5,
              Math.random() > 0.4 ? '#fde68a' : '#fed7aa',
            );
          }
        },
        emitImpact(x, y, z, colorHex, count = 14) {
          for (let i = 0; i < count; i++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 2.5 + Math.random() * 5.0;
            spawnOne(
              x,
              y,
              z,
              Math.cos(ang) * spd,
              2.0 + Math.random() * 4.5,
              Math.sin(ang) * spd,
              0.42 + Math.random() * 0.28,
              0.14 + Math.random() * 0.14,
              -12,
              i % 3 === 0 ? '#ffffff' : colorHex,
            );
          }
        },
        emitSurgeStreak(x, y, z, tx, tz) {
          for (let i = 0; i < 2; i++) {
            spawnOne(
              x + (Math.random() - 0.5) * 0.9,
              y + 0.3 + Math.random() * 1.1,
              z + (Math.random() - 0.5) * 0.9,
              -tx * (5 + Math.random() * 4),
              0.2 + Math.random() * 0.4,
              -tz * (5 + Math.random() * 4),
              0.24 + Math.random() * 0.14,
              0.13,
              0,
              Math.random() > 0.5 ? '#38bdf8' : '#facc15',
            );
          }
        },
        emitConfetti(x, y, z, count = 28) {
          const palette = [
            '#facc15',
            '#ef4444',
            '#38bdf8',
            '#22c55e',
            '#f97316',
            '#a855f7',
          ];
          for (let i = 0; i < count; i++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 2 + Math.random() * 6;
            spawnOne(
              x + (Math.random() - 0.5) * 1.5,
              y + 1.0 + Math.random() * 1.5,
              z + (Math.random() - 0.5) * 1.5,
              Math.cos(ang) * spd,
              4.5 + Math.random() * 5.5,
              Math.sin(ang) * spd,
              1.1 + Math.random() * 0.9,
              0.16 + Math.random() * 0.1,
              -6.5,
              palette[i % palette.length],
            );
          }
        },
      }),
      [pool],
    );

    useFrame((_, delta) => {
      const mesh = meshRef.current;
      if (!mesh) return;
      if (paused) return;

      const dt = Math.min(delta, 0.08);
      for (let i = 0; i < MAX_PARTICLES; i++) {
        const p = pool[i];
        if (!p.active) {
          mesh.setMatrixAt(i, _hiddenMatrix);
          continue;
        }
        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          mesh.setMatrixAt(i, _hiddenMatrix);
          continue;
        }
        p.vy += p.gravity * dt;
        p.x += p.vx * dt;
        p.y = Math.max(0.04, p.y + p.vy * dt);
        p.z += p.vz * dt;
        p.rot += p.vRot * dt;

        const lifeFrac = p.life / p.maxLife;
        const sc = p.size * (0.35 + lifeFrac * 0.9);
        _pDummy.position.set(p.x, p.y, p.z);
        _pDummy.rotation.set(p.rot, p.rot * 0.7, 0);
        _pDummy.scale.set(sc, sc, sc);
        _pDummy.updateMatrix();
        mesh.setMatrixAt(i, _pDummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    });

    return (
      <instancedMesh
        ref={meshRef}
        args={[undefined, undefined, MAX_PARTICLES]}
        frustumCulled={false}>
        <dodecahedronGeometry args={[1, 0]} />
        <meshStandardMaterial roughness={0.6} />
      </instancedMesh>
    );
  },
);
