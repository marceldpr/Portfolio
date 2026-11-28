import * as THREE from "three";
import { StudioRoom } from "./studioRoom";

/** Soft studio light: procedural room environment (no HDRI file) + one key light with soft self-shadowing. */
export function setupLighting(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  // current three has no PCFSoftShadowMap; PCF at radius 1.5 matches the design's soft shadows best
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new StudioRoom();
  const env = pmrem.fromScene(room, 0.04).texture;
  room.dispose();
  scene.environment = env;
  scene.environmentIntensity = 0.62;
  pmrem.dispose();

  const hemi = new THREE.HemisphereLight(0xf6f4ee, 0x8d9296, 0.55);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xfffaf2, 1.55);
  key.position.set(-2.6, 3.4, 4.2);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -5;
  key.shadow.camera.right = 5;
  key.shadow.camera.top = 3.5;
  key.shadow.camera.bottom = -3.5;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 14;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.012;
  key.shadow.radius = 1.5;
  scene.add(key);
  scene.add(key.target);

  return { key, hemi, env };
}
