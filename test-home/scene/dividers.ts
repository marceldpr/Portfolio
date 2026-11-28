import * as T from "three";

// Project the frame from the same world plane and camera as the hero. SVG keeps
// the hairlines crisp while letting them extend beyond the inset WebGL canvas.
export function createDividers(svg: SVGSVGElement, canvas: HTMLCanvasElement,
  projector: T.PerspectiveCamera, depth: number) {
  const paths = Array.from({ length: 4 }, () => {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    svg.append(path);
    return path;
  });
  let segments: [T.Vector3, T.Vector3][] = [];
  let width = 1;
  let height = 1;
  let left = 0;
  let top = 0;
  let frameWidth = 1;

  function point(x: number, y: number, view: T.PerspectiveCamera) {
    const forward = view.getWorldDirection(new T.Vector3());
    const ray = new T.Vector3((x - left) / width * 2 - 1, 1 - (y - top) / height * 2, 0)
      .unproject(view).sub(view.position).normalize();
    return ray.multiplyScalar(depth / ray.dot(forward)).add(view.position);
  }

  function resize() {
    const frame = svg.getBoundingClientRect();
    const poster = canvas.getBoundingClientRect();
    width = poster.width;
    height = poster.height;
    left = poster.left - frame.left;
    top = poster.top - frame.top;
    frameWidth = frame.width;
    svg.setAttribute("viewBox", `0 0 ${frame.width} ${frame.height}`);
    const frontPoint = (x: number, y: number) => point(x, y, projector);

    const right = left + width;
    const bottom = top + height;
    segments = [
      [frontPoint(0, top - 0.5), frontPoint(frame.width, top - 0.5)],
      [frontPoint(0, bottom + 0.5), frontPoint(frame.width, bottom + 0.5)],
      [frontPoint(left + 0.5, 0), frontPoint(left + 0.5, bottom)],
      [frontPoint(right - 0.5, 0), frontPoint(right - 0.5, bottom)],
    ];
  }

  function render(camera: T.PerspectiveCamera, progress: number) {
    camera.updateMatrixWorld();
    segments.forEach(([start, end], index) => {
      if (index === 1) {
        // Continue the bottom edge's turn in 3D, finishing with its endpoints
        // reversed along the original horizontal boundary above the logos.
        const finish = T.MathUtils.smoothstep(progress, 0.35, 1);
        const targetStart = point(frameWidth, top + height + 0.5, camera);
        const targetEnd = point(0, top + height + 0.5, camera);
        const plane = projector.quaternion.clone().slerp(camera.quaternion, finish);
        const direction = new T.Vector3(Math.cos(Math.PI * finish), -Math.sin(Math.PI * finish), 0)
          .applyQuaternion(plane);
        const center = start.clone().add(end).multiplyScalar(0.5)
          .lerp(targetStart.clone().add(targetEnd).multiplyScalar(0.5), finish);
        const halfLength = T.MathUtils.lerp(start.distanceTo(end), targetStart.distanceTo(targetEnd), finish) / 2;
        start = center.clone().addScaledVector(direction, -halfLength);
        end = center.clone().addScaledVector(direction, halfLength);
      }
      const a = start.clone().project(camera);
      const b = end.clone().project(camera);
      paths[index].setAttribute("d",
        `M${left + (a.x + 1) * width / 2},${top + (1 - a.y) * height / 2}` +
        `L${left + (b.x + 1) * width / 2},${top + (1 - b.y) * height / 2}`);
    });
  }

  return { resize, render, dispose() { svg.replaceChildren(); } };
}
