import {useFrame} from '@react-three/fiber';
import {CuboidCollider, RigidBody} from '@react-three/rapier';
import React, {useEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {
  LANE_COUNT,
  TRACK_CURVE_RADIUS,
  TRACK_HALF_WIDTH,
  TRACK_STRAIGHT_LEN,
  TRACK_TOTAL_LAP,
  createTrackSample,
  sampleTrack,
} from '../trackMath';
import {createSeededRandom} from '../utils';

/** Creates a procedural canvas texture with repeating wrap. */
function makeCanvasTexture(
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  w = 512,
  h = 512,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Builds a smooth closed ribbon BufferGeometry along the stadium oval. */
function buildOvalRibbonGeometry(
  latInner: number,
  latOuter: number,
  yInner: number,
  yOuter: number,
  segments: number,
  vRepeat: number,
): any {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const sampleIn = createTrackSample();
  const sampleOut = createTrackSample();

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const s = t * TRACK_TOTAL_LAP;
    sampleTrack(s, latInner, sampleIn);
    sampleTrack(s, latOuter, sampleOut);

    positions.push(sampleIn.x, yInner, sampleIn.z);
    positions.push(sampleOut.x, yOuter, sampleOut.z);

    uvs.push(0, t * vRepeat);
    uvs.push(1, t * vRepeat);

    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      // Forward tangent crossed with outward width points down; reverse
      // the winding so the top of the track/apron faces the chase camera.
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/** Atmospheric horizon blur cylinder matching fog color. */
function HazeWall({
  radius = 195,
  height = 55,
  color = '#a7dcff',
}: {
  radius?: number;
  height?: number;
  color?: string;
}) {
  const texture = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    const col = new THREE.Color(color);
    const r = Math.round(col.r * 255);
    const g = Math.round(col.g * 255);
    const b = Math.round(col.b * 255);
    const grad = ctx.createLinearGradient(0, 256, 0, 0);
    grad.addColorStop(0, `rgba(${r},${g},${b},1)`);
    grad.addColorStop(0.55, `rgba(${r},${g},${b},0.35)`);
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 16, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }, [color]);

  return (
    <mesh position={[0, height * 0.35, 0]}>
      <cylinderGeometry args={[radius, radius, height, 48, 1, true]} />
      <meshBasicMaterial
        map={texture}
        transparent
        side={THREE.DoubleSide}
        fog={false}
        depthWrite={false}
      />
    </mesh>
  );
}

// Allocation-free scratch objects for crowd animation
const _crowdDummy = new THREE.Object3D();
const _crowdColor = new THREE.Color();

interface CrowdSlot {
  x: number;
  y: number;
  z: number;
  rotY: number;
  phase: number;
  scale: number;
}

/**
 * Instanced animated cartoon stadium crowd (bodies + oversized heads + hair/caps)
 * cheering dynamically around all grandstand tiers.
 */
function AnimatedSpectators({
  excitementRef,
  paused,
  economical=false,
}: {
  excitementRef: React.MutableRefObject<number>;
  paused: boolean;
  economical?:boolean;
}) {
  const COUNT = 340;
  const lastUpdate=useRef(-1);
  const bodyMeshRef = useRef<THREE.InstancedMesh>(null);
  const headMeshRef = useRef<THREE.InstancedMesh>(null);
  const hairMeshRef = useRef<THREE.InstancedMesh>(null);

  const {slots, shirtColors, skinColors, hairColors} = useMemo(() => {
    const rng = createSeededRandom(202607);
    const sample = createTrackSample();
    const result: CrowdSlot[] = [];

    const shirtPalette = [
      '#ef4444',
      '#3b82f6',
      '#facc15',
      '#10b981',
      '#f97316',
      '#a855f7',
      '#ec4899',
      '#06b6d4',
      '#f8fafc',
    ];
    const skinPalette = ['#f8caa6', '#e8b08a', '#c98863', '#8d5524', '#fcd9b8'];
    const hairPalette = [
      '#1f2937',
      '#5c341d',
      '#eab308',
      '#b45309',
      '#7c3aed',
      '#0284c7',
      '#dc2626',
    ];

    const shirts: string[] = [];
    const skins: string[] = [];
    const hairs: string[] = [];

    for (let i = 0; i < COUNT; i++) {
      const tier = i % 5;
      const frac = (i + rng() * 0.45) / COUNT;
      const s = frac * TRACK_TOTAL_LAP;
      const lat = TRACK_HALF_WIDTH + 6.4 + tier * 2.55 + (rng() - 0.5) * 0.5;
      const y = 2.0 + tier * 1.45;
      sampleTrack(s, lat, sample);

      // Face inward toward the track (opposite outward normal)
      const faceInRotY = Math.atan2(-sample.rx, -sample.rz);
      result.push({
        x: sample.x,
        y,
        z: sample.z,
        rotY: faceInRotY + (rng() - 0.5) * 0.35,
        phase: frac * Math.PI * 16 + rng() * 2.5,
        scale: 0.92 + rng() * 0.24,
      });

      shirts.push(shirtPalette[Math.floor(rng() * shirtPalette.length)]);
      skins.push(skinPalette[Math.floor(rng() * skinPalette.length)]);
      hairs.push(hairPalette[Math.floor(rng() * hairPalette.length)]);
    }

    return {
      slots: result,
      shirtColors: shirts,
      skinColors: skins,
      hairColors: hairs,
    };
  }, []);

  // Initialize instance colors once
  useEffect(() => {
    const b = bodyMeshRef.current;
    const h = headMeshRef.current;
    const hr = hairMeshRef.current;
    if (!b || !h || !hr) return;

    for (let i = 0; i < COUNT; i++) {
      _crowdColor.set(shirtColors[i]);
      b.setColorAt(i, _crowdColor);
      _crowdColor.set(skinColors[i]);
      h.setColorAt(i, _crowdColor);
      _crowdColor.set(hairColors[i]);
      hr.setColorAt(i, _crowdColor);
    }
    if (b.instanceColor) b.instanceColor.needsUpdate = true;
    if (h.instanceColor) h.instanceColor.needsUpdate = true;
    if (hr.instanceColor) hr.instanceColor.needsUpdate = true;
  }, [shirtColors, skinColors, hairColors]);

  useFrame(({clock}) => {
    if (paused) return;
    const b = bodyMeshRef.current;
    const h = headMeshRef.current;
    const hr = hairMeshRef.current;
    if (!b || !h || !hr) return;

    const t = clock.getElapsedTime();
    // The distant crowd does not need to animate at the local runner's rate.
    if(economical&&t-lastUpdate.current<1/15)return;
    lastUpdate.current=t;
    const excite = excitementRef.current;
    const bounceAmp = 0.14 + excite * 0.28;
    const freq = 4.2 + excite * 3.8;

    for (let i = 0; i < COUNT; i++) {
      const slot = slots[i];
      const wave = Math.max(0, Math.sin(t * freq + slot.phase));
      const hop = wave * bounceAmp;

      // Body
      _crowdDummy.position.set(slot.x, slot.y + 0.42 + hop, slot.z);
      _crowdDummy.rotation.set(0, slot.rotY, Math.sin(t * 3 + slot.phase) * 0.08);
      _crowdDummy.scale.set(slot.scale, slot.scale, slot.scale);
      _crowdDummy.updateMatrix();
      b.setMatrixAt(i, _crowdDummy.matrix);

      // Oversized cartoon head
      _crowdDummy.position.set(slot.x, slot.y + 1.05 + hop, slot.z);
      _crowdDummy.rotation.set(0, slot.rotY, 0);
      _crowdDummy.scale.set(slot.scale, slot.scale, slot.scale);
      _crowdDummy.updateMatrix();
      h.setMatrixAt(i, _crowdDummy.matrix);

      // Hair cap
      _crowdDummy.position.set(slot.x, slot.y + 1.24 + hop, slot.z);
      _crowdDummy.scale.set(slot.scale * 1.06, slot.scale * 0.65, slot.scale * 1.06);
      _crowdDummy.updateMatrix();
      hr.setMatrixAt(i, _crowdDummy.matrix);
    }
    b.instanceMatrix.needsUpdate = true;
    h.instanceMatrix.needsUpdate = true;
    hr.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      <instancedMesh
        ref={bodyMeshRef}
        args={[undefined, undefined, COUNT]}
        frustumCulled={false}>
        <capsuleGeometry args={[0.28, 0.44, 4, 8]} />
        <meshStandardMaterial roughness={0.75} />
      </instancedMesh>
      <instancedMesh
        ref={headMeshRef}
        args={[undefined, undefined, COUNT]}
        frustumCulled={false}>
        <sphereGeometry args={[0.3, 10, 8]} />
        <meshStandardMaterial roughness={0.6} />
      </instancedMesh>
      <instancedMesh
        ref={hairMeshRef}
        args={[undefined, undefined, COUNT]}
        frustumCulled={false}>
        <sphereGeometry args={[0.3, 8, 6]} />
        <meshStandardMaterial roughness={0.75} />
      </instancedMesh>
    </group>
  );
}

/** Stylized fluffy daytime clouds drifting high above the stadium. */
function StadiumClouds() {
  const clouds = useMemo(() => {
    const rng = createSeededRandom(99412);
    return Array.from({length: 14}, (_, i) => {
      const angle = (i / 14) * Math.PI * 2 + rng() * 0.25;
      const dist = 95 + rng() * 75;
      return {
        id: i,
        x: Math.cos(angle) * dist,
        y: 38 + rng() * 18,
        z: Math.sin(angle) * dist,
        scale: 3.5 + rng() * 3.5,
      };
    });
  }, []);

  return (
    <group>
      {clouds.map((c) => (
        <group
          key={c.id}
          position={[c.x, c.y, c.z]}
          scale={[c.scale, c.scale * 0.55, c.scale * 0.7]}>
          <mesh position={[0, 0, 0]}>
            <sphereGeometry args={[2.2, 10, 8]} />
            <meshBasicMaterial color="#ffffff" fog={false} />
          </mesh>
          <mesh position={[-1.9, -0.3, 0.2]}>
            <sphereGeometry args={[1.6, 10, 8]} />
            <meshBasicMaterial color="#f0f9ff" fog={false} />
          </mesh>
          <mesh position={[1.9, -0.25, -0.15]}>
            <sphereGeometry args={[1.7, 10, 8]} />
            <meshBasicMaterial color="#f0f9ff" fog={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Grand Checkered Finish Arch positioned smoothly at `s = raceLength`. */
function FinishArch({raceLength}: {raceLength: number}) {
  const pose = useMemo(() => {
    const s = createTrackSample();
    sampleTrack(raceLength, 0, s);
    return s;
  }, [raceLength]);

  const bannerTex = useMemo(
    () =>
      makeCanvasTexture(
        (ctx, w, h) => {
          const sq = 32;
          for (let y = 0; y < h; y += sq) {
            for (let x = 0; x < w; x += sq) {
              const dark = ((x / sq + y / sq) | 0) % 2 === 0;
              ctx.fillStyle = dark ? '#0f172a' : '#ffffff';
              ctx.fillRect(x, y, sq, sq);
            }
          }
          ctx.fillStyle = 'rgba(234, 88, 12, 0.9)';
          ctx.fillRect(w * 0.2, h * 0.22, w * 0.6, h * 0.56);
          ctx.strokeStyle = '#facc15';
          ctx.lineWidth = 8;
          ctx.strokeRect(w * 0.2, h * 0.22, w * 0.6, h * 0.56);
          ctx.fillStyle = '#ffffff';
          ctx.font = '900 58px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('FINISH', w / 2, h / 2);
        },
        512,
        128,
      ),
    [],
  );

  const lineTex = useMemo(
    () =>
      makeCanvasTexture(
        (ctx, w, h) => {
          const cols = 16;
          const rows = 2;
          const cw = w / cols;
          const ch = h / rows;
          for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
              ctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#0f172a';
              ctx.fillRect(c * cw, r * ch, cw, ch);
            }
          }
        },
        512,
        64,
      ),
    [],
  );

  return (
    <group position={[pose.x, 0, pose.z]} rotation={[0, pose.rotY, 0]}>
      {/* Checkered finish strip on the track */}
      <mesh position={[0, 0.032, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[TRACK_HALF_WIDTH * 2, 1.3]} />
        <meshStandardMaterial map={lineTex} roughness={0.6} />
      </mesh>
      {/* Left & Right Pillars */}
      <mesh position={[-TRACK_HALF_WIDTH - 0.5, 3.2, 0]} castShadow>
        <cylinderGeometry args={[0.32, 0.38, 6.4, 12]} />
        <meshStandardMaterial color="#facc15" roughness={0.35} />
      </mesh>
      <mesh position={[TRACK_HALF_WIDTH + 0.5, 3.2, 0]} castShadow>
        <cylinderGeometry args={[0.32, 0.38, 6.4, 12]} />
        <meshStandardMaterial color="#facc15" roughness={0.35} />
      </mesh>
      {/* Overhead Finish Banner */}
      <mesh position={[0, 5.7, 0]} castShadow>
        <boxGeometry args={[TRACK_HALF_WIDTH * 2 + 1.4, 1.5, 0.45]} />
        <meshStandardMaterial map={bannerTex} roughness={0.4} />
      </mesh>
      {/* Glowing celebration bulbs along top */}
      {[-4.5, -2.25, 0, 2.25, 4.5].map((x) => (
        <mesh key={x} position={[x, 6.6, 0]}>
          <sphereGeometry args={[0.22, 10, 8]} />
          <meshBasicMaterial color="#fef08a" />
        </mesh>
      ))}
    </group>
  );
}

/** Starting Line & Starting Blocks at s = 0. */
function StartingLine() {
  const pose = useMemo(() => {
    const s = createTrackSample();
    sampleTrack(0, 0, s);
    return s;
  }, []);

  return (
    <group position={[pose.x, 0, pose.z]} rotation={[0, pose.rotY, 0]}>
      <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[TRACK_HALF_WIDTH * 2, 0.4]} />
        <meshStandardMaterial color="#ffffff" roughness={0.7} />
      </mesh>
      {[-3.6, -1.2, 1.2, 3.6].map((laneX) => (
        <group key={laneX} position={[laneX, 0.06, 0.55]}>
          <mesh castShadow>
            <boxGeometry args={[0.6, 0.1, 0.7]} />
            <meshStandardMaterial color="#1e293b" roughness={0.5} />
          </mesh>
          <mesh position={[-0.16, 0.1, 0.12]} rotation={[0.45, 0, 0]} castShadow>
            <boxGeometry args={[0.16, 0.14, 0.22]} />
            <meshStandardMaterial color="#38bdf8" roughness={0.4} />
          </mesh>
          <mesh position={[0.16, 0.1, -0.04]} rotation={[0.45, 0, 0]} castShadow>
            <boxGeometry args={[0.16, 0.14, 0.22]} />
            <meshStandardMaterial color="#38bdf8" roughness={0.4} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/**
 * Full 3D Cartoon Athletics Stadium:
 * - Curved orange 4-lane track with crisp white markings
 * - Striped lush green infield + undulating outer park hills
 * - Multi-tier grandstands with colorful seating & animated crowd
 * - Trackside advertising boards & floodlight towers
 * - Rapier flat physics ground plane underneath
 */
export const StadiumEnvironment = React.memo(function StadiumEnvironment({
  raceLength,
  excitementRef,
  paused,
  noPhysics = false,
  economicalCrowd = false,
}: {
  raceLength: number;
  excitementRef: React.MutableRefObject<number>;
  paused: boolean;
  noPhysics?: boolean;
  economicalCrowd?:boolean;
}) {
  // Procedural running surface: red rubber in career, original terracotta in legacy mode.
  const trackTex = useMemo(
    () =>
      makeCanvasTexture(
        (ctx, w, h) => {
          ctx.fillStyle = noPhysics ? '#b9212d' : '#e4542c';
          ctx.fillRect(0, 0, w, h);

          // Subtle rubberized athletics track grain
          const rng = createSeededRandom(4401);
          for (let i = 0; i < 6000; i++) {
            const x = rng() * w;
            const y = rng() * h;
            ctx.fillStyle =
              rng() > 0.5 ? (noPhysics ? 'rgba(255,130,130,0.20)' : 'rgba(255,140,80,0.22)') : (noPhysics ? 'rgba(100,12,27,0.18)' : 'rgba(155,40,12,0.18)');
            ctx.fillRect(x, y, 2, 2);
          }

          // Subtle alternating lane brightness bands for crisp lane readability
          const laneW = w / LANE_COUNT;
          for (let l = 0; l < LANE_COUNT; l++) {
            if (l % 2 === 1) {
              ctx.fillStyle = 'rgba(255,255,255,0.05)';
              ctx.fillRect(l * laneW, 0, laneW, h);
            }
          }

          // Crisp white lane dividers & outer borders
          ctx.fillStyle = '#ffffff';
          const lineW = 8;
          ctx.fillRect(0, 0, lineW * 1.2, h);
          ctx.fillRect(w - lineW * 1.2, 0, lineW * 1.2, h);
          for (let l = 1; l < LANE_COUNT; l++) {
            ctx.fillRect(l * laneW - lineW / 2, 0, lineW, h);
          }
        },
        512,
        512,
        1,
        1,
      ),
    [noPhysics],
  );

  // Striped stadium infield grass texture
  const grassTex = useMemo(
    () =>
      makeCanvasTexture(
        (ctx, w, h) => {
          const stripes = 8;
          const sw = w / stripes;
          for (let i = 0; i < stripes; i++) {
            ctx.fillStyle = i % 2 === 0 ? '#3ea342' : '#4ab84e';
            ctx.fillRect(i * sw, 0, sw, h);
          }
          const rng = createSeededRandom(8812);
          for (let i = 0; i < 4000; i++) {
            ctx.fillStyle =
              rng() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(20,60,20,0.1)';
            ctx.fillRect(rng() * w, rng() * h, 2, 3);
          }
        },
        512,
        512,
        10,
        10,
      ),
    [],
  );

  // Red & white athletics inner curb texture
  const curbTex = useMemo(
    () =>
      makeCanvasTexture(
        (ctx, w, h) => {
          const bands = 8;
          const bh = h / bands;
          for (let i = 0; i < bands; i++) {
            ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#dc2626';
            ctx.fillRect(0, i * bh, w, bh);
          }
        },
        64,
        256,
        1,
        1,
      ),
    [],
  );

  // Sponsor advertising board texture
  const adBoardTex = useMemo(
    () =>
      makeCanvasTexture(
        (ctx, w, h) => {
          const panels = [
            {bg: '#0284c7', fg: '#ffffff', accent: '#facc15', text: 'HURDLE CUP'},
            {bg: '#facc15', fg: '#0f172a', accent: '#ea580c', text: 'SPRINT PRO'},
            {bg: '#16a34a', fg: '#ffffff', accent: '#bbf7d0', text: 'TURBO TRACK'},
            {bg: '#9333ea', fg: '#ffffff', accent: '#38bdf8', text: 'GOLD MEDAL'},
          ];
          const ph = h / panels.length;
          panels.forEach((p, idx) => {
            const y0 = idx * ph;
            ctx.fillStyle = p.bg;
            ctx.fillRect(0, y0, w, ph);
            ctx.fillStyle = p.accent;
            ctx.fillRect(0, y0, 26, ph);
            ctx.fillRect(w - 26, y0, 26, ph);
            ctx.save();
            ctx.translate(w / 2, y0 + ph / 2);
            ctx.rotate(-Math.PI / 2);
            ctx.fillStyle = p.fg;
            ctx.font = '900 32px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(p.text, 0, 0);
            ctx.restore();
          });
        },
        128,
        1024,
        1,
        1,
      ),
    [],
  );

  // Curved oval geometries (memoized once)
  const {
    trackGeo,
    innerCurbGeo,
    outerApronGeo,
    adWallGeo,
    standTiers,
    outerParkGeo,
    floodlights,
  } = useMemo(() => {
    const segs = 140;
    const tGeo = buildOvalRibbonGeometry(
      -TRACK_HALF_WIDTH,
      TRACK_HALF_WIDTH,
      0.02,
      0.02,
      segs,
      36,
    );
    const curbG = buildOvalRibbonGeometry(
      -TRACK_HALF_WIDTH - 0.5,
      -TRACK_HALF_WIDTH,
      0.1,
      0.1,
      segs,
      54,
    );
    const apronG = buildOvalRibbonGeometry(
      TRACK_HALF_WIDTH,
      TRACK_HALF_WIDTH + 5.2,
      0.01,
      0.01,
      segs,
      20,
    );
    // Vertical advertising wall ribbon standing around outer track perimeter
    const wallG = buildOvalRibbonGeometry(
      TRACK_HALF_WIDTH + 3.2,
      TRACK_HALF_WIDTH + 3.25,
      0.02,
      1.35,
      segs,
      24,
    );

    // 5 colorful rising grandstand seating tiers around the entire stadium oval
    const tierColors = ['#2563eb', '#eab308', '#ef4444', '#0ea5e9', '#10b981'];
    const tiers = tierColors.map((color, idx) => {
      const inner = TRACK_HALF_WIDTH + 5.2 + idx * 2.55;
      const outer = inner + 2.55;
      const y = 1.45 + idx * 1.45;
      return {
        color,
        riserGeo: buildOvalRibbonGeometry(
          inner,
          inner + 0.08,
          y - 1.45,
          y,
          96,
          1,
        ),
        seatGeo: buildOvalRibbonGeometry(inner, outer, y, y, 96, 1),
      };
    });

    // Undulating outer park ground with downward horizon skirt (no floating edges!)
    const park = new THREE.PlaneGeometry(420, 420, 48, 48);
    park.rotateX(-Math.PI / 2);
    const pos = park.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const dist = Math.hypot(x, z);
      // Keep central stadium area flat at y = -0.02, gently rolling hills outside stands, curving down at far edge
      let y = -0.02;
      if (dist > 95) {
        const hill =
          Math.sin(x * 0.045) * Math.cos(z * 0.045) * 4.5 +
          Math.sin((x + z) * 0.025) * 2.5;
        const blend = Math.min(1, (dist - 95) / 35);
        y += hill * blend;
      }
      if (dist > 155) {
        const drop = (dist - 155) / 55;
        y -= drop * drop * 12;
      }
      pos.setY(i, y);
    }
    park.computeVertexNormals();

    // 8 tall stadium floodlight towers positioned symmetrically around outer stadium rim
    const sample = createTrackSample();
    const lights: Array<{x: number; z: number; rotY: number; id: number}> = [];
    for (let i = 0; i < 8; i++) {
      const s = ((i + 0.5) / 8) * TRACK_TOTAL_LAP;
      sampleTrack(s, TRACK_HALF_WIDTH + 21, sample);
      lights.push({
        id: i,
        x: sample.x,
        z: sample.z,
        rotY: Math.atan2(-sample.rx, -sample.rz),
      });
    }

    return {
      trackGeo: tGeo,
      innerCurbGeo: curbG,
      outerApronGeo: apronG,
      adWallGeo: wallG,
      standTiers: tiers,
      outerParkGeo: park,
      floodlights: lights,
    };
  }, []);

  // Center infield oval chalk circle radius
  const infieldHalfZ = TRACK_STRAIGHT_LEN * 0.5;
  const infieldRadiusX = TRACK_CURVE_RADIUS - TRACK_HALF_WIDTH - 0.5;

  return (
    <group>
      {/* Flat Rapier physics ground floor covering entire stadium (NO trimesh on curved track!) */}
      {!noPhysics && <RigidBody type="fixed" friction={0.8}>
        <CuboidCollider args={[180, 0.5, 180]} position={[0, -0.5, 0]} />
      </RigidBody>}

      {/* Undulating outer green park ground & stadium infield grass */}
      <mesh geometry={outerParkGeo} receiveShadow>
        <meshStandardMaterial map={grassTex} roughness={0.92} />
      </mesh>

      {/* Crisp white infield athletics chalk field markings */}
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[12, 12.4, 36]} />
        <meshStandardMaterial color="#e2f8e4" roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[infieldRadiusX * 1.4, 0.4]} />
        <meshStandardMaterial color="#e2f8e4" roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.02, -infieldHalfZ]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[6.5, 6.9, 28]} />
        <meshStandardMaterial color="#e2f8e4" roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.02, infieldHalfZ]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[6.5, 6.9, 28]} />
        <meshStandardMaterial color="#e2f8e4" roughness={0.85} />
      </mesh>

      {/* Curved 4-Lane Running Track */}
      <mesh geometry={trackGeo} receiveShadow>
        <meshStandardMaterial map={trackTex} roughness={0.78} />
      </mesh>

      {/* Inner Red & White Track Curb */}
      <mesh geometry={innerCurbGeo} receiveShadow>
        <meshStandardMaterial map={curbTex} roughness={0.65} />
      </mesh>

      {/* Outer Track Concrete Apron */}
      <mesh geometry={outerApronGeo} receiveShadow>
        <meshStandardMaterial color="#cbd5e1" roughness={0.88} />
      </mesh>

      {/* Trackside Colorful Advertising Boards */}
      <mesh geometry={adWallGeo} castShadow receiveShadow>
        <meshStandardMaterial
          map={adBoardTex}
          roughness={0.5}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Multi-tier Colorful Stadium Grandstands */}
      {standTiers.map((tier, idx) => (
        <group key={idx}>
          <mesh geometry={tier.riserGeo} receiveShadow>
            <meshStandardMaterial
              color="#e2e8f0"
              roughness={0.85}
              side={THREE.DoubleSide}
            />
          </mesh>
          <mesh geometry={tier.seatGeo} receiveShadow>
            <meshStandardMaterial
              color={tier.color}
              roughness={0.68}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      ))}

      {/* Stadium Upper Rim Concrete Wall */}
      <mesh
        geometry={useMemo(
          () =>
            buildOvalRibbonGeometry(
              TRACK_HALF_WIDTH + 18,
              TRACK_HALF_WIDTH + 18.4,
              0,
              10.2,
              96,
              1,
            ),
          [],
        )}>
        <meshStandardMaterial
          color="#f1f5f9"
          roughness={0.85}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Tall Stadium Floodlight Towers */}
      {floodlights.map((fl) => (
        <group
          key={fl.id}
          position={[fl.x, 0, fl.z]}
          rotation={[0, fl.rotY, 0]}>
          <mesh position={[0, 14, 0]}>
            <cylinderGeometry args={[0.55, 0.9, 28, 8]} />
            <meshStandardMaterial
              color="#94a3b8"
              roughness={0.55}
              metalness={0.35}
            />
          </mesh>
          {/* Floodlight head angled inward */}
          <group position={[0, 27.5, -0.8]} rotation={[0.35, 0, 0]}>
            <mesh>
              <boxGeometry args={[6.4, 2.6, 0.7]} />
              <meshStandardMaterial color="#334155" roughness={0.5} />
            </mesh>
            <mesh position={[0, 0, -0.4]}>
              <planeGeometry args={[5.8, 2.0]} />
              <meshBasicMaterial color="#fef9c3" />
            </mesh>
          </group>
        </group>
      ))}

      {/* Animated Cartoon Spectators filling the grandstands */}
      <AnimatedSpectators excitementRef={excitementRef} paused={paused} economical={economicalCrowd} />

      {/* Starting Line & Blocks + Checkered Finish Arch */}
      <StartingLine />
      <FinishArch raceLength={raceLength} />

      {/* Fluffy Daytime Clouds & Atmospheric Horizon Haze Wall */}
      <StadiumClouds />
      <HazeWall radius={195} height={58} color="#a7dcff" />
    </group>
  );
});
