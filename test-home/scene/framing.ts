import * as T from "three";

// Rotate from the poster to its furthest right-hand view, then let the hero scroll away.
// The projector stays at the front so scrolling back reconstructs the poster.
export function createFraming(camera: T.PerspectiveCamera, projector: T.PerspectiveCamera) {
  const front = new T.Vector3(0, 3.55, 17.7);
  const focus = new T.Vector3(0, 2.92, -1.05);
  const furthest = new T.Vector3(13.8, 4.46, 12.25);
  let widthFit = 1;

  function resize(aspect: number) {
    widthFit = Math.max(1, 0.97 / aspect);
    const fov = T.MathUtils.radToDeg(2 * Math.atan(Math.tan(T.MathUtils.degToRad(20)) * widthFit));
    for (const view of [camera, projector]) {
      view.aspect = aspect;
      view.fov = fov;
      view.updateProjectionMatrix();
    }
    projector.position.copy(front);
    projector.lookAt(focus);
    projector.updateMatrixWorld();
  }

  /** Moves the camera; returns how far the sculpture is revealed (0 at the front, 1 away from it). */
  function setProgress(progress: number) {
    const t = T.MathUtils.smoothstep(progress, 0, 1);
    camera.position.lerpVectors(front, furthest, t);
    camera.lookAt(focus);
    camera.rotateZ(0.115 * t / widthFit);
    return T.MathUtils.smoothstep(camera.position.distanceTo(front), 0.12, 10.5);
  }

  return { resize, setProgress, focusDistance: front.distanceTo(focus) };
}
