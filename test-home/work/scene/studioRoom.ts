import * as THREE from "three";

/**
 * The studio room the prints are lit by, rendered once into a PMREM environment map. This is three.js r170's
 * RoomEnvironment (MIT, after google/model-viewer's EnvironmentScene): r171+ rebuilt that class with different
 * lights, which brightens the prints, so the design's version is kept here.
 */
export class StudioRoom extends THREE.Scene {
  constructor() {
    super();
    const geometry = new THREE.BoxGeometry();
    geometry.deleteAttribute("uv");
    const roomMaterial = new THREE.MeshStandardMaterial({ side: THREE.BackSide });
    const boxMaterial = new THREE.MeshStandardMaterial();

    const mainLight = new THREE.PointLight(0xffffff, 900, 28, 2);
    mainLight.position.set(0.418, 16.199, 0.3);
    this.add(mainLight);

    const room = new THREE.Mesh(geometry, roomMaterial);
    room.position.set(-0.757, 13.219, 0.717);
    room.scale.set(31.713, 28.305, 28.591);
    this.add(room);

    // [position, y rotation, scale]
    const boxes: [number, number, number, number, number, number, number][] = [
      [-10.906, 2.009, 1.846, -0.195, 2.328, 7.905, 4.651],
      [-5.607, -0.754, -0.758, 0.994, 1.97, 1.534, 3.955],
      [6.167, 0.857, 7.803, 0.561, 3.927, 6.285, 3.687],
      [-2.017, 0.018, 6.124, 0.333, 2.002, 4.566, 2.064],
      [2.291, -0.756, -2.621, -0.286, 1.546, 1.552, 1.496],
      [-2.193, -0.369, -5.547, 0.516, 3.875, 3.487, 2.986],
    ];
    for (const [x, y, z, ry, sx, sy, sz] of boxes) {
      const box = new THREE.Mesh(geometry, boxMaterial);
      box.position.set(x, y, z);
      box.rotation.set(0, ry, 0);
      box.scale.set(sx, sy, sz);
      this.add(box);
    }

    // emissive panels: [intensity, position, scale]
    const panels: [number, number, number, number, number, number, number][] = [
      [50, -16.116, 14.37, 8.208, 0.1, 2.428, 2.739], // -x right
      [50, -16.109, 18.021, -8.207, 0.1, 2.425, 2.751], // -x left
      [17, 14.904, 12.198, -1.832, 0.15, 4.265, 6.331], // +x
      [43, -0.462, 8.89, 14.52, 4.38, 5.441, 0.088], // +z
      [20, 3.235, 11.486, -12.541, 2.5, 2.0, 0.1], // -z
      [100, 0.0, 20.0, 0.0, 1.0, 0.1, 1.0], // +y
    ];
    for (const [k, x, y, z, sx, sy, sz] of panels) {
      const material = new THREE.MeshBasicMaterial();
      material.color.setScalar(k);
      const panel = new THREE.Mesh(geometry, material);
      panel.position.set(x, y, z);
      panel.scale.set(sx, sy, sz);
      this.add(panel);
    }
  }

  dispose() {
    const resources = new Set<{ dispose: () => void }>();
    this.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        resources.add(o.geometry);
        resources.add(o.material as THREE.Material);
      }
    });
    resources.forEach((r) => r.dispose());
  }
}
