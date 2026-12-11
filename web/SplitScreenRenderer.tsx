import {useFrame, useThree} from '@react-three/fiber';
import {useEffect, type MutableRefObject} from 'react';
import * as THREE from 'three';

/** Render one shared Three.js world through two cameras, not two simulations. */
export function SplitScreenRenderer({rivalCameraRef}: {rivalCameraRef: MutableRefObject<THREE.PerspectiveCamera | null>}) {
  const {gl, scene, camera, size} = useThree();
  useEffect(() => {
    const rival = new THREE.PerspectiveCamera(64, 1, 0.1, 420);
    rivalCameraRef.current = rival;
    return () => { rivalCameraRef.current = null; };
  }, [rivalCameraRef]);
  useFrame(() => {
    const w = gl.domElement.width;
    const h = gl.domElement.height;
    const leftWidth = Math.floor(w / 2);
    const rightWidth = w - leftWidth;
    const rival = rivalCameraRef.current;
    if (!rival || !w || !h) return;
    const primary = camera as THREE.PerspectiveCamera;
    primary.aspect = leftWidth / h;
    primary.updateProjectionMatrix();
    rival.aspect = rightWidth / h;
    rival.updateProjectionMatrix();
    gl.setScissorTest(true);
    gl.setViewport(0, 0, leftWidth, h);
    gl.setScissor(0, 0, leftWidth, h);
    gl.clear(true, true, true);
    gl.render(scene, primary);
    gl.clearDepth();
    gl.setViewport(leftWidth, 0, rightWidth, h);
    gl.setScissor(leftWidth, 0, rightWidth, h);
    gl.clear(true, true, true);
    gl.render(scene, rival);
    gl.setScissorTest(false);
    gl.setViewport(0, 0, w, h);
  }, 1);
  return null;
}
