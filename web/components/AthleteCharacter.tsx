import {useFrame} from '@react-three/fiber';
import React, {forwardRef, useMemo, useRef} from 'react';
import * as THREE from 'three';
import type {AthleteId, RunnerAnimData} from '../types';

export interface AthleteCharacterProps {
  athlete: AthleteId;
  animRef: React.MutableRefObject<RunnerAnimData>;
  castShadow?: boolean;
  isPlayer?: boolean;
}

/**
 * Expressive stylized 3D cartoon athlete (John or Mary).
 * Authored natively facing -Z with feet resting strictly at local Y = 0.
 * Drives all 14 animation states (idle, crouch, accel, run, jump, hurdle, land,
 * push, pushed, stumble, fall, getup, victory, defeat) imperatively in useFrame.
 */
export const AthleteCharacter = forwardRef<THREE.Group, AthleteCharacterProps>(
  function AthleteCharacter(
    {athlete, animRef, castShadow = true, isPlayer = false},
    ref,
  ) {
    const isJohn = athlete === 'john';

    // Articulated skeletal joint refs
    const bodyPivotRef = useRef<THREE.Group>(null);
    const torsoRef = useRef<THREE.Group>(null);
    const headRef = useRef<THREE.Group>(null);
    const ponytailRef = useRef<THREE.Group>(null);
    const leftEyeRef = useRef<THREE.Mesh>(null);
    const rightEyeRef = useRef<THREE.Mesh>(null);
    const mouthRef = useRef<THREE.Mesh>(null);

    const leftUpperArmRef = useRef<THREE.Group>(null);
    const leftLowerArmRef = useRef<THREE.Group>(null);
    const rightUpperArmRef = useRef<THREE.Group>(null);
    const rightLowerArmRef = useRef<THREE.Group>(null);

    const leftThighRef = useRef<THREE.Group>(null);
    const leftShinRef = useRef<THREE.Group>(null);
    const rightThighRef = useRef<THREE.Group>(null);
    const rightShinRef = useRef<THREE.Group>(null);

    const surgeAuraRef = useRef<THREE.Mesh>(null);
    const stridePhaseRef = useRef(isJohn ? 0 : Math.PI * 0.6);

    const palette = useMemo(() => {
      if (isJohn) {
        return {
          skin: '#f3be96',
          skinShade: '#df9d73',
          hair: '#5c341d',
          hairHighlight: '#7c482a',
          topMain: '#18181b',
          topTrim: '#f8fafc',
          shorts: '#111827',
          shoeMain: '#0f172a',
          shoeSole: '#ffffff',
          shoeAccent: '#38bdf8',
          bibColor: '#ffffff',
          bibStripe: '#0284c7',
          browColor: '#3f2212',
        };
      }
      return {
        skin: '#f8caa6',
        skinShade: '#e4a77f',
        hair: '#5b21b6',
        hairHighlight: '#7c3aed',
        topMain: '#f97316',
        topTrim: '#fef3c7',
        shorts: '#1e1b4b',
        shoeMain: '#ea580c',
        shoeSole: '#ffffff',
        shoeAccent: '#c084fc',
        bibColor: '#ffffff',
        bibStripe: '#f97316',
        browColor: '#4c1d95',
      };
    }, [isJohn]);

    // Procedural race bib texture ("01" for John, "02" for Mary)
    const bibTexture = useMemo(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 96;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 128, 96);
      ctx.fillStyle = palette.bibStripe;
      ctx.fillRect(0, 0, 128, 18);
      ctx.fillRect(0, 82, 128, 14);
      ctx.fillStyle = '#0f172a';
      ctx.font = '900 50px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isJohn ? '01' : '02', 64, 52);
      const tex = new THREE.CanvasTexture(canvas);
      tex.needsUpdate = true;
      return tex;
    }, [isJohn, palette.bibStripe]);

    useFrame(({clock}, delta) => {
      const dt = Math.min(delta, 0.08);
      const t = clock.getElapsedTime();
      const data = animRef.current;
      const state = data.animState;

      const body = bodyPivotRef.current;
      const torso = torsoRef.current;
      const head = headRef.current;
      const lUA = leftUpperArmRef.current;
      const lLA = leftLowerArmRef.current;
      const rUA = rightUpperArmRef.current;
      const rLA = rightLowerArmRef.current;
      const lTh = leftThighRef.current;
      const lSh = leftShinRef.current;
      const rTh = rightThighRef.current;
      const rSh = rightShinRef.current;

      if (
        !body ||
        !torso ||
        !head ||
        !lUA ||
        !lLA ||
        !rUA ||
        !rLA ||
        !lTh ||
        !lSh ||
        !rTh ||
        !rSh
      ) {
        return;
      }

      // Advance sprint stride smoothly proportional to speed
      const strideFreq = 10.5 + data.speedRatio * 6.5;
      if (state === 'run' || state === 'accel' || state === 'stumble') {
        stridePhaseRef.current += dt * strideFreq;
      }
      const p = stridePhaseRef.current;

      // Natural blinking
      const blinkCycle = (t + (isJohn ? 0 : 1.7)) % 3.6;
      const blinkScaleY = blinkCycle > 3.48 ? 0.12 : 1.0;
      if (leftEyeRef.current) leftEyeRef.current.scale.y = blinkScaleY;
      if (rightEyeRef.current) rightEyeRef.current.scale.y = blinkScaleY;

      // Expressive mouth scaling
      if (mouthRef.current) {
        const shocked =
          state === 'fall' || state === 'pushed' || state === 'stumble';
        const cheering = state === 'victory' || state === 'push';
        mouthRef.current.scale.set(
          shocked ? 0.8 : cheering ? 1.25 : 1.0,
          shocked ? 1.8 : cheering ? 1.4 : 0.75,
          1,
        );
      }

      // Surge visual aura
      if (surgeAuraRef.current) {
        surgeAuraRef.current.visible = data.surging;
        if (data.surging) {
          const pulse = 1.0 + Math.sin(t * 24) * 0.08;
          surgeAuraRef.current.scale.set(pulse, 1.05, pulse);
        }
      }

      // Target pose variables (defaults = upright neutral)
      let bodyY = 0;
      let bodyPitch = 0;
      let bodyRoll = -data.lateralLean * 0.24;
      let bodyYaw = 0;
      let torsoPitch = 0;
      let torsoYaw = 0;
      let headPitch = 0;
      let headYaw = 0;

      let lThX = 0;
      let lShX = 0;
      let rThX = 0;
      let rShX = 0;
      let lUAX = 0;
      let lUAZ = 0.14;
      let lLAX = -0.3;
      let rUAX = 0;
      let rUAZ = -0.14;
      let rLAX = -0.3;

      if (state === 'idle') {
        const breath = Math.sin(t * 2.8);
        bodyY = breath * 0.02;
        torsoPitch = 0.04 + breath * 0.02;
        lUAX = breath * 0.06;
        rUAX = -breath * 0.06;
        lLAX = -0.35;
        rLAX = -0.35;
        headYaw = Math.sin(t * 1.1) * 0.12;
      } else if (state === 'crouch') {
        // Ready on starting blocks!
        bodyY = -0.26;
        torsoPitch = -0.68;
        headPitch = 0.45;
        lThX = 0.85;
        lShX = -1.15;
        rThX = -0.35;
        rShX = -0.75;
        lUAX = 0.8;
        lLAX = -0.45;
        rUAX = -0.45;
        rLAX = -0.8;
      } else if (state === 'accel' || state === 'run') {
        const s = Math.sin(p);
        const c = Math.cos(p);
        const amp = state === 'accel' ? 0.95 : 1.08;
        const leanFwd = state === 'accel' ? -0.36 : -0.22 - data.speedRatio * 0.08;

        bodyY = Math.abs(c) * 0.11;
        torsoPitch = leanFwd;
        torsoYaw = -s * 0.18;
        headPitch = -leanFwd * 0.55;

        // Expressive pumping legs with bent knee recovery
        lThX = s * amp;
        lShX = s > 0 ? -0.25 - c * 0.35 : -1.25 - Math.abs(s) * 0.35;
        rThX = -s * amp;
        rShX = -s > 0 ? -0.25 + c * 0.35 : -1.25 - Math.abs(s) * 0.35;

        // Pumping runner arms
        lUAX = -s * 1.05;
        lLAX = -1.25;
        rUAX = s * 1.05;
        rLAX = -1.25;
      } else if (state === 'jump' || state === 'hurdle') {
        // Athletic hurdle clearance: lead leg straight forward, trail leg tucked!
        const rising = data.vy > 0;
        torsoPitch = rising ? -0.38 : -0.25;
        headPitch = 0.18;
        lThX = 1.28; // Lead leg extended over crossbar
        lShX = -0.18;
        rThX = -0.55; // Trail leg bent & tucked cleanly
        rShX = -1.55;
        lUAX = -0.65;
        lUAZ = 0.35;
        lLAX = -0.9;
        rUAX = 1.15;
        rUAZ = -0.25;
        rLAX = -0.85;
      } else if (state === 'land') {
        bodyY = -0.14;
        torsoPitch = -0.28;
        lThX = 0.45;
        lShX = -0.75;
        rThX = -0.25;
        rShX = -0.55;
        lUAX = -0.5;
        lLAX = -1.0;
        rUAX = 0.5;
        rLAX = -1.0;
      } else if (state === 'push') {
        // Aggressive shoulder/arm shove toward rival!
        const dir = data.pushDir >= 0 ? 1 : -1;
        bodyRoll = dir * 0.36;
        torsoPitch = -0.26;
        torsoYaw = -dir * 0.55;
        headYaw = dir * 0.35;
        lThX = Math.sin(p) * 0.7;
        rThX = -Math.sin(p) * 0.7;
        lShX = -0.6;
        rShX = -0.6;
        if (dir > 0) {
          rUAX = 0.3;
          rUAZ = -1.25;
          rLAX = -0.25;
          lUAX = -0.5;
          lLAX = -1.0;
        } else {
          lUAX = 0.3;
          lUAZ = 1.25;
          lLAX = -0.25;
          rUAX = -0.5;
          rLAX = -1.0;
        }
      } else if (state === 'pushed') {
        // Knockback recoil!
        const dir = data.pushDir >= 0 ? 1 : -1;
        bodyRoll = -dir * 0.48;
        torsoPitch = 0.28;
        headPitch = -0.2;
        lUAX = 0.6;
        lUAZ = 0.85;
        rUAX = 0.6;
        rUAZ = -0.85;
        lThX = 0.35;
        rThX = -0.35;
      } else if (state === 'stumble') {
        // Wobbly arm-windmilling stumble!
        const wob = Math.sin(t * 22);
        bodyY = -0.08 + Math.abs(wob) * 0.05;
        bodyRoll = wob * 0.32;
        torsoPitch = -0.34 + wob * 0.12;
        lUAX = 0.5 + wob * 0.7;
        lUAZ = 0.85;
        lLAX = -0.35;
        rUAX = 0.5 - wob * 0.7;
        rUAZ = -0.85;
        rLAX = -0.35;
        lThX = Math.sin(p) * 0.6;
        rThX = -Math.sin(p) * 0.6;
        lShX = -0.8;
        rShX = -0.8;
      } else if (state === 'fall') {
        // Dramatic full-body tumble onto track
        const k = Math.min(1, data.stateTime / 0.28);
        bodyY = -0.45 * k;
        bodyPitch = -1.35 * k;
        bodyRoll = 0.25 * k;
        lUAX = 1.1 * k;
        lUAZ = 0.55;
        lLAX = -0.5;
        rUAX = 0.9 * k;
        rUAZ = -0.55;
        rLAX = -0.5;
        lThX = -0.35 * k;
        lShX = -0.8 * k;
        rThX = 0.25 * k;
        rShX = -0.6 * k;
      } else if (state === 'getup') {
        // Push up from hands & knees back into sprint!
        const k = Math.min(1, data.stateTime / 0.45);
        const inv = 1 - k;
        bodyY = -0.42 * inv;
        bodyPitch = -1.1 * inv;
        torsoPitch = -0.35;
        headPitch = 0.45 * inv;
        lUAX = 1.0 * inv;
        lLAX = -0.4;
        rUAX = 1.0 * inv;
        rLAX = -0.4;
        lThX = 0.95 * inv;
        lShX = -1.3 * inv;
        rThX = 0.5 * inv;
        rShX = -1.0 * inv;
      } else if (state === 'victory') {
        // Celebratory jumping fist pumps!
        const hop = Math.abs(Math.sin(t * 7.5));
        bodyY = hop * 0.32;
        bodyYaw = Math.sin(t * 3.2) * 0.28;
        torsoPitch = 0.08;
        lUAX = 2.65 + Math.sin(t * 10) * 0.22;
        lUAZ = 0.35;
        lLAX = -0.45;
        rUAX = 2.65 - Math.sin(t * 10) * 0.22;
        rUAZ = -0.35;
        rLAX = -0.45;
        lThX = hop * 0.35;
        rThX = -hop * 0.25;
        lShX = -hop * 0.55;
        rShX = -hop * 0.55;
      } else if (state === 'defeat') {
        // Disappointed slump, hands on knees / head shake
        bodyY = -0.12;
        torsoPitch = -0.32;
        headPitch = -0.22;
        headYaw = Math.sin(t * 3.5) * 0.24;
        lUAX = 0.32;
        lLAX = -0.35;
        rUAX = 0.32;
        rLAX = -0.35;
        lThX = 0.22;
        lShX = -0.42;
        rThX = 0.22;
        rShX = -0.42;
      }

      // Smoothly blend joint angles so transitions feel lively & rubbery
      const blend = Math.min(1, dt * 18);
      body.position.y = THREE.MathUtils.lerp(body.position.y, bodyY, blend);
      body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, bodyPitch, blend);
      body.rotation.z = THREE.MathUtils.lerp(body.rotation.z, bodyRoll, blend);
      body.rotation.y = THREE.MathUtils.lerp(body.rotation.y, bodyYaw, blend);

      torso.rotation.x = THREE.MathUtils.lerp(
        torso.rotation.x,
        torsoPitch,
        blend,
      );
      torso.rotation.y = THREE.MathUtils.lerp(
        torso.rotation.y,
        torsoYaw,
        blend,
      );
      head.rotation.x = THREE.MathUtils.lerp(head.rotation.x, headPitch, blend);
      head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, headYaw, blend);

      lTh.rotation.x = THREE.MathUtils.lerp(lTh.rotation.x, lThX, blend);
      lSh.rotation.x = THREE.MathUtils.lerp(lSh.rotation.x, lShX, blend);
      rTh.rotation.x = THREE.MathUtils.lerp(rTh.rotation.x, rThX, blend);
      rSh.rotation.x = THREE.MathUtils.lerp(rSh.rotation.x, rShX, blend);

      lUA.rotation.x = THREE.MathUtils.lerp(lUA.rotation.x, lUAX, blend);
      lUA.rotation.z = THREE.MathUtils.lerp(lUA.rotation.z, lUAZ, blend);
      lLA.rotation.x = THREE.MathUtils.lerp(lLA.rotation.x, lLAX, blend);

      rUA.rotation.x = THREE.MathUtils.lerp(rUA.rotation.x, rUAX, blend);
      rUA.rotation.z = THREE.MathUtils.lerp(rUA.rotation.z, rUAZ, blend);
      rLA.rotation.x = THREE.MathUtils.lerp(rLA.rotation.x, rLAX, blend);

      // Mary's bouncing ponytail
      if (ponytailRef.current) {
        const bounce =
          state === 'run' || state === 'accel'
            ? Math.sin(p * 2) * 0.25
            : Math.sin(t * 4) * 0.08;
        ponytailRef.current.rotation.x = 0.35 + bounce;
        ponytailRef.current.rotation.z = -data.lateralLean * 0.35;
      }
    });

    return (
      <group ref={ref}>
        {/* Surge Energy Aura Shell */}
        <mesh ref={surgeAuraRef} position={[0, 1.05, 0]} visible={false}>
          <capsuleGeometry args={[0.48, 0.95, 8, 12]} />
          <meshBasicMaterial
            color="#38bdf8"
            transparent
            opacity={0.28}
            depthWrite={false}
          />
        </mesh>

        {/* Subtle Player / Rival indicator ring at ground level */}
        {isPlayer && (
          <mesh position={[0, 0.035, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.44, 0.56, 24]} />
            <meshBasicMaterial
              color="#facc15"
              transparent
              opacity={0.75}
              depthWrite={false}
            />
          </mesh>
        )}

        {/* Root articulated body pivot (feet at y = 0) */}
        <group ref={bodyPivotRef}>
          {/* Pelvis / Shorts hip base at y = 0.72 */}
          <mesh position={[0, 0.72, 0]} castShadow={castShadow}>
            <capsuleGeometry args={[0.19, 0.12, 8, 14]} />
            <meshStandardMaterial color={palette.shorts} roughness={0.65} />
          </mesh>

          {/* LEFT LEG (hip pivot y = 0.68 -> thigh 0.34 -> shin 0.30 -> shoe bottom at 0.0) */}
          <group ref={leftThighRef} position={[-0.125, 0.68, 0]}>
            {/* Shorts cuff */}
            <mesh position={[0, -0.09, 0]} castShadow={castShadow}>
              <cylinderGeometry args={[0.098, 0.092, 0.18, 12]} />
              <meshStandardMaterial color={palette.shorts} roughness={0.65} />
            </mesh>
            {/* Upper thigh */}
            <mesh position={[0, -0.2, 0]} castShadow={castShadow}>
              <capsuleGeometry args={[0.078, 0.18, 6, 12]} />
              <meshStandardMaterial color={palette.skin} roughness={0.55} />
            </mesh>
            {/* Knee & Lower shin */}
            <group ref={leftShinRef} position={[0, -0.34, 0]}>
              <mesh position={[0, -0.14, 0]} castShadow={castShadow}>
                <capsuleGeometry args={[0.068, 0.16, 6, 12]} />
                <meshStandardMaterial color={palette.skin} roughness={0.55} />
              </mesh>
              {/* Sock */}
              <mesh position={[0, -0.24, 0]} castShadow={castShadow}>
                <cylinderGeometry args={[0.068, 0.065, 0.09, 10]} />
                <meshStandardMaterial color="#f8fafc" roughness={0.7} />
              </mesh>
              {/* Running Shoe (faces -Z, bottom at local -0.34 -> world y = 0) */}
              <group position={[0, -0.295, -0.055]}>
                <mesh castShadow={castShadow}>
                  <boxGeometry args={[0.15, 0.075, 0.28]} />
                  <meshStandardMaterial
                    color={palette.shoeMain}
                    roughness={0.45}
                  />
                </mesh>
                {/* White foam sole */}
                <mesh position={[0, -0.032, 0]}>
                  <boxGeometry args={[0.16, 0.026, 0.29]} />
                  <meshStandardMaterial
                    color={palette.shoeSole}
                    roughness={0.5}
                  />
                </mesh>
                {/* Toe cap */}
                <mesh position={[0, -0.005, -0.13]} castShadow={castShadow}>
                  <sphereGeometry args={[0.072, 10, 8]} />
                  <meshStandardMaterial
                    color={palette.shoeAccent}
                    roughness={0.4}
                  />
                </mesh>
              </group>
            </group>
          </group>

          {/* RIGHT LEG */}
          <group ref={rightThighRef} position={[0.125, 0.68, 0]}>
            <mesh position={[0, -0.09, 0]} castShadow={castShadow}>
              <cylinderGeometry args={[0.098, 0.092, 0.18, 12]} />
              <meshStandardMaterial color={palette.shorts} roughness={0.65} />
            </mesh>
            <mesh position={[0, -0.2, 0]} castShadow={castShadow}>
              <capsuleGeometry args={[0.078, 0.18, 6, 12]} />
              <meshStandardMaterial color={palette.skin} roughness={0.55} />
            </mesh>
            <group ref={rightShinRef} position={[0, -0.34, 0]}>
              <mesh position={[0, -0.14, 0]} castShadow={castShadow}>
                <capsuleGeometry args={[0.068, 0.16, 6, 12]} />
                <meshStandardMaterial color={palette.skin} roughness={0.55} />
              </mesh>
              <mesh position={[0, -0.24, 0]} castShadow={castShadow}>
                <cylinderGeometry args={[0.068, 0.065, 0.09, 10]} />
                <meshStandardMaterial color="#f8fafc" roughness={0.7} />
              </mesh>
              <group position={[0, -0.295, -0.055]}>
                <mesh castShadow={castShadow}>
                  <boxGeometry args={[0.15, 0.075, 0.28]} />
                  <meshStandardMaterial
                    color={palette.shoeMain}
                    roughness={0.45}
                  />
                </mesh>
                <mesh position={[0, -0.032, 0]}>
                  <boxGeometry args={[0.16, 0.026, 0.29]} />
                  <meshStandardMaterial
                    color={palette.shoeSole}
                    roughness={0.5}
                  />
                </mesh>
                <mesh position={[0, -0.005, -0.13]} castShadow={castShadow}>
                  <sphereGeometry args={[0.072, 10, 8]} />
                  <meshStandardMaterial
                    color={palette.shoeAccent}
                    roughness={0.4}
                  />
                </mesh>
              </group>
            </group>
          </group>

          {/* UPPER TORSO GROUP (pivots at waist y = 0.78) */}
          <group ref={torsoRef} position={[0, 0.78, 0]}>
            {/* Athletic Torso / Singlet */}
            <mesh position={[0, 0.24, 0]} castShadow={castShadow}>
              <capsuleGeometry args={[0.21, 0.26, 8, 16]} />
              <meshStandardMaterial color={palette.topMain} roughness={0.55} />
            </mesh>
            {/* Chest accent stripe */}
            <mesh position={[0, 0.34, 0]} castShadow={castShadow}>
              <cylinderGeometry args={[0.214, 0.214, 0.09, 16]} />
              <meshStandardMaterial color={palette.topTrim} roughness={0.5} />
            </mesh>
            {/* Front & Back Race Bibs (Front at -Z, Back at +Z) */}
            <mesh position={[0, 0.24, -0.212]} rotation={[0, Math.PI, 0]}>
              <planeGeometry args={[0.22, 0.17]} />
              <meshStandardMaterial map={bibTexture} roughness={0.7} />
            </mesh>
            <mesh position={[0, 0.24, 0.212]}>
              <planeGeometry args={[0.22, 0.17]} />
              <meshStandardMaterial map={bibTexture} roughness={0.7} />
            </mesh>

            {/* Shoulders */}
            <mesh position={[-0.23, 0.41, 0]} castShadow={castShadow}>
              <sphereGeometry args={[0.095, 12, 10]} />
              <meshStandardMaterial color={palette.skin} roughness={0.55} />
            </mesh>
            <mesh position={[0.23, 0.41, 0]} castShadow={castShadow}>
              <sphereGeometry args={[0.095, 12, 10]} />
              <meshStandardMaterial color={palette.skin} roughness={0.55} />
            </mesh>

            {/* LEFT ARM */}
            <group ref={leftUpperArmRef} position={[-0.25, 0.41, 0]}>
              <mesh position={[0, -0.14, 0]} castShadow={castShadow}>
                <capsuleGeometry args={[0.064, 0.16, 6, 12]} />
                <meshStandardMaterial color={palette.skin} roughness={0.55} />
              </mesh>
              <group ref={leftLowerArmRef} position={[0, -0.26, 0]}>
                <mesh position={[0, -0.12, 0]} castShadow={castShadow}>
                  <capsuleGeometry args={[0.056, 0.14, 6, 12]} />
                  <meshStandardMaterial color={palette.skin} roughness={0.55} />
                </mesh>
                {/* Wristband */}
                <mesh position={[0, -0.18, 0]}>
                  <cylinderGeometry args={[0.06, 0.06, 0.055, 10]} />
                  <meshStandardMaterial
                    color={palette.shoeAccent}
                    roughness={0.5}
                  />
                </mesh>
                {/* Rounded Hand */}
                <mesh position={[0, -0.25, 0]} castShadow={castShadow}>
                  <sphereGeometry args={[0.068, 10, 10]} />
                  <meshStandardMaterial color={palette.skin} roughness={0.55} />
                </mesh>
              </group>
            </group>

            {/* RIGHT ARM */}
            <group ref={rightUpperArmRef} position={[0.25, 0.41, 0]}>
              <mesh position={[0, -0.14, 0]} castShadow={castShadow}>
                <capsuleGeometry args={[0.064, 0.16, 6, 12]} />
                <meshStandardMaterial color={palette.skin} roughness={0.55} />
              </mesh>
              <group ref={rightLowerArmRef} position={[0, -0.26, 0]}>
                <mesh position={[0, -0.12, 0]} castShadow={castShadow}>
                  <capsuleGeometry args={[0.056, 0.14, 6, 12]} />
                  <meshStandardMaterial color={palette.skin} roughness={0.55} />
                </mesh>
                <mesh position={[0, -0.18, 0]}>
                  <cylinderGeometry args={[0.06, 0.06, 0.055, 10]} />
                  <meshStandardMaterial
                    color={palette.shoeAccent}
                    roughness={0.5}
                  />
                </mesh>
                <mesh position={[0, -0.25, 0]} castShadow={castShadow}>
                  <sphereGeometry args={[0.068, 10, 10]} />
                  <meshStandardMaterial color={palette.skin} roughness={0.55} />
                </mesh>
              </group>
            </group>

            {/* NECK */}
            <mesh position={[0, 0.52, 0]} castShadow={castShadow}>
              <cylinderGeometry args={[0.075, 0.088, 0.12, 12]} />
              <meshStandardMaterial color={palette.skin} roughness={0.55} />
            </mesh>

            {/* OVERSIZED EXPRESSIVE CARTOON HEAD (faces -Z) */}
            <group ref={headRef} position={[0, 0.78, 0]}>
              {/* Main rounded head */}
              <mesh scale={[1.0, 1.08, 0.98]} castShadow={castShadow}>
                <sphereGeometry args={[0.285, 20, 20]} />
                <meshStandardMaterial color={palette.skin} roughness={0.48} />
              </mesh>

              {/* Ears */}
              <mesh position={[-0.27, -0.01, 0.02]} castShadow={castShadow}>
                <sphereGeometry args={[0.065, 10, 10]} />
                <meshStandardMaterial color={palette.skin} roughness={0.52} />
              </mesh>
              <mesh position={[0.27, -0.01, 0.02]} castShadow={castShadow}>
                <sphereGeometry args={[0.065, 10, 10]} />
                <meshStandardMaterial color={palette.skin} roughness={0.52} />
              </mesh>

              {/* Expressive Face Features (on -Z front face!) */}
              {/* Left & Right Eyes (sclera + dark iris + specular sparkle) */}
              <group position={[-0.1, 0.03, -0.255]}>
                <mesh ref={leftEyeRef} scale={[1, 1, 0.5]}>
                  <sphereGeometry args={[0.062, 12, 12]} />
                  <meshStandardMaterial color="#ffffff" roughness={0.2} />
                </mesh>
                <mesh position={[0, 0, -0.028]}>
                  <sphereGeometry args={[0.033, 10, 10]} />
                  <meshStandardMaterial color="#111827" roughness={0.15} />
                </mesh>
                <mesh position={[0.014, 0.015, -0.056]}>
                  <sphereGeometry args={[0.012, 8, 8]} />
                  <meshBasicMaterial color="#ffffff" />
                </mesh>
              </group>

              <group position={[0.1, 0.03, -0.255]}>
                <mesh ref={rightEyeRef} scale={[1, 1, 0.5]}>
                  <sphereGeometry args={[0.062, 12, 12]} />
                  <meshStandardMaterial color="#ffffff" roughness={0.2} />
                </mesh>
                <mesh position={[0, 0, -0.028]}>
                  <sphereGeometry args={[0.033, 10, 10]} />
                  <meshStandardMaterial color="#111827" roughness={0.15} />
                </mesh>
                <mesh position={[0.014, 0.015, -0.056]}>
                  <sphereGeometry args={[0.012, 8, 8]} />
                  <meshBasicMaterial color="#ffffff" />
                </mesh>
              </group>

              {/* Eyebrows */}
              <mesh
                position={[-0.105, 0.115, -0.255]}
                rotation={[0, 0, isJohn ? -0.18 : 0.1]}>
                <boxGeometry args={[0.095, 0.026, 0.03]} />
                <meshStandardMaterial
                  color={palette.browColor}
                  roughness={0.7}
                />
              </mesh>
              <mesh
                position={[0.105, 0.115, -0.255]}
                rotation={[0, 0, isJohn ? 0.18 : -0.1]}>
                <boxGeometry args={[0.095, 0.026, 0.03]} />
                <meshStandardMaterial
                  color={palette.browColor}
                  roughness={0.7}
                />
              </mesh>

              {/* Sculpted Nose */}
              <mesh position={[0, -0.02, -0.29]} castShadow={castShadow}>
                <sphereGeometry args={[0.04, 10, 10]} />
                <meshStandardMaterial
                  color={palette.skinShade}
                  roughness={0.5}
                />
              </mesh>

              {/* Rosy Cheeks */}
              <mesh position={[-0.175, -0.045, -0.22]}>
                <sphereGeometry args={[0.038, 8, 8]} />
                <meshStandardMaterial
                  color="#fb7185"
                  roughness={0.6}
                  transparent
                  opacity={0.45}
                />
              </mesh>
              <mesh position={[0.175, -0.045, -0.22]}>
                <sphereGeometry args={[0.038, 8, 8]} />
                <meshStandardMaterial
                  color="#fb7185"
                  roughness={0.6}
                  transparent
                  opacity={0.45}
                />
              </mesh>

              {/* Expressive Mouth */}
              <mesh
                ref={mouthRef}
                position={[0, -0.115, -0.26]}
                scale={[1, 0.75, 1]}>
                <capsuleGeometry args={[0.03, 0.06, 6, 10]} />
                <meshStandardMaterial color="#b91c1c" roughness={0.4} />
              </mesh>

              {/* SCULPTED HAIRSTYLE */}
              {isJohn ? (
                <group>
                  {/* Main sculpted brown hair crown */}
                  <mesh
                    position={[0, 0.11, 0.035]}
                    scale={[1.05, 0.88, 1.08]}
                    castShadow={castShadow}>
                    <sphereGeometry args={[0.285, 18, 16]} />
                    <meshStandardMaterial
                      color={palette.hair}
                      roughness={0.72}
                    />
                  </mesh>
                  {/* Swept front quiff bangs */}
                  <mesh
                    position={[0.04, 0.25, -0.13]}
                    rotation={[0.25, -0.2, -0.18]}
                    scale={[1.3, 0.65, 0.85]}
                    castShadow={castShadow}>
                    <sphereGeometry args={[0.135, 14, 12]} />
                    <meshStandardMaterial
                      color={palette.hairHighlight}
                      roughness={0.68}
                    />
                  </mesh>
                  {/* Side hair tufts */}
                  <mesh
                    position={[-0.23, 0.09, -0.02]}
                    scale={[0.45, 0.9, 0.85]}
                    castShadow={castShadow}>
                    <sphereGeometry args={[0.14, 10, 10]} />
                    <meshStandardMaterial
                      color={palette.hair}
                      roughness={0.72}
                    />
                  </mesh>
                  <mesh
                    position={[0.23, 0.09, -0.02]}
                    scale={[0.45, 0.9, 0.85]}
                    castShadow={castShadow}>
                    <sphereGeometry args={[0.14, 10, 10]} />
                    <meshStandardMaterial
                      color={palette.hair}
                      roughness={0.72}
                    />
                  </mesh>
                </group>
              ) : (
                <group>
                  {/* Mary's distinctive blue-purple sculpted hair */}
                  <mesh
                    position={[0, 0.1, 0.04]}
                    scale={[1.06, 0.92, 1.08]}
                    castShadow={castShadow}>
                    <sphereGeometry args={[0.29, 18, 16]} />
                    <meshStandardMaterial
                      color={palette.hair}
                      roughness={0.62}
                    />
                  </mesh>
                  {/* Swept side bangs */}
                  <mesh
                    position={[-0.14, 0.21, -0.14]}
                    rotation={[0.2, 0.3, 0.35]}
                    scale={[1.1, 0.55, 0.8]}
                    castShadow={castShadow}>
                    <sphereGeometry args={[0.13, 12, 10]} />
                    <meshStandardMaterial
                      color={palette.hairHighlight}
                      roughness={0.58}
                    />
                  </mesh>
                  <mesh
                    position={[0.14, 0.21, -0.14]}
                    rotation={[0.2, -0.3, -0.35]}
                    scale={[1.1, 0.55, 0.8]}
                    castShadow={castShadow}>
                    <sphereGeometry args={[0.13, 12, 10]} />
                    <meshStandardMaterial
                      color={palette.hairHighlight}
                      roughness={0.58}
                    />
                  </mesh>
                  {/* Bright sporty cyan headband */}
                  <mesh
                    position={[0, 0.165, -0.015]}
                    rotation={[Math.PI / 2 - 0.38, 0, 0]}>
                    <torusGeometry args={[0.275, 0.028, 10, 24]} />
                    <meshStandardMaterial color="#38bdf8" roughness={0.35} />
                  </mesh>
                  {/* Bouncing high ponytail at +Z back of head */}
                  <group ref={ponytailRef} position={[0, 0.13, 0.27]}>
                    <mesh position={[0, -0.02, 0.06]} castShadow={castShadow}>
                      <sphereGeometry args={[0.115, 12, 12]} />
                      <meshStandardMaterial
                        color={palette.hairHighlight}
                        roughness={0.58}
                      />
                    </mesh>
                    <mesh
                      position={[0, -0.16, 0.15]}
                      rotation={[0.45, 0, 0]}
                      castShadow={castShadow}>
                      <capsuleGeometry args={[0.085, 0.18, 8, 12]} />
                      <meshStandardMaterial
                        color={palette.hair}
                        roughness={0.62}
                      />
                    </mesh>
                  </group>
                </group>
              )}
            </group>
          </group>
        </group>
      </group>
    );
  },
);
