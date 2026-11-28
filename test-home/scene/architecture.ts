import * as T from "three";

function roundedRect(width: number, height: number, radius: number) {
  const x = width / 2;
  const y = height / 2;
  const s = new T.Shape();
  s.moveTo(-x + radius, -y);
  s.lineTo(x - radius, -y);
  s.quadraticCurveTo(x, -y, x, -y + radius);
  s.lineTo(x, y - radius);
  s.quadraticCurveTo(x, y, x - radius, y);
  s.lineTo(-x + radius, y);
  s.quadraticCurveTo(-x, y, -x, y - radius);
  s.lineTo(-x, -y + radius);
  s.quadraticCurveTo(-x, -y, -x + radius, -y);
  return s;
}

function extrude(shape: T.Shape, depth: number, bevel: number) {
  return new T.ExtrudeGeometry(shape, {
    depth: depth - 2 * bevel,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 4,
    curveSegments: 18,
  }).translate(0, 0, -depth / 2 + bevel);
}

function foldedSurface() {
  const curve = new T.CatmullRomCurve3([
    new T.Vector3(0, 5.92, -2.03),
    new T.Vector3(0, 4.12, -1.50),
    new T.Vector3(0, 1.27, -.06),
    new T.Vector3(0, .42, 2.21),
    new T.Vector3(0, .69, 3.72),
    new T.Vector3(0, 1.79, 4.21),
  ]);
  const widthSegments = 40;
  const lengthSegments = 96;
  const positions: number[] = [];
  const indices: number[] = [];
  const halfWidth = 2.26;
  const thickness = .145;
  for (let side = 0; side < 2; side++) {
    const offset = side ? -thickness / 2 : thickness / 2;
    for (let j = 0; j <= lengthSegments; j++) {
      const v = j / lengthSegments;
      const point = curve.getPoint(v);
      const tangent = curve.getTangent(v);
      for (let i = 0; i <= widthSegments; i++) {
        const u = i / widthSegments;
        const cross = u * 2 - 1;
        const fold = Math.sin(Math.PI * v) * cross;
        positions.push(cross * halfWidth - 1.78 + .68 * v * v,
          point.y + .37 * cross * (1 - v) + .39 * fold + tangent.z * offset,
          point.z + .48 * fold - tangent.y * offset);
      }
    }
  }

  const stride = widthSegments + 1;
  const layer = stride * (lengthSegments + 1);
  for (let j = 0; j < lengthSegments; j++) {
    for (let i = 0; i < widthSegments; i++) {
      const a = j * stride + i;
      const b = a + stride;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
      indices.push(a + layer, a + 1 + layer, b + layer, a + 1 + layer, b + 1 + layer, b + layer);
    }
  }
  const perimeter: number[] = [];
  for (let i = 0; i <= widthSegments; i++) perimeter.push(i);
  for (let j = 1; j <= lengthSegments; j++) perimeter.push(j * stride + widthSegments);
  for (let i = widthSegments - 1; i >= 0; i--) perimeter.push(lengthSegments * stride + i);
  for (let j = lengthSegments - 1; j > 0; j--) perimeter.push(j * stride);
  for (let i = 0; i < perimeter.length; i++) {
    const a = perimeter[i];
    const b = perimeter[(i + 1) % perimeter.length];
    indices.push(a, b, a + layer, b, b + layer, a + layer);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function sweepGeometry() {
  const positions: number[] = [];
  const indices: number[] = [];
  function row(y: number, z: number) {
    const i = positions.length / 3;
    positions.push(-90, y, z, 90, y, z);
    if (i > 0) indices.push(i - 2, i - 1, i, i - 1, i + 1, i);
  }
  row(-.04, 85);
  for (let i = 0; i <= 36; i++) {
    const a = Math.PI / 2 * i / 36;
    row(-.04 + 4.9 * (1 - Math.cos(a)), -3.32 - 4.9 * Math.sin(a));
  }
  row(55, -8.22);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function buildSculpture(world: T.Scene, body: T.Material, studio: T.Material, marks: T.Path[]) {
  function add(geometry: T.BufferGeometry, material: T.Material, x = 0, y = 0, z = 0) {
    const mesh = new T.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    world.add(mesh);
    return mesh;
  }
  add(sweepGeometry(), studio);
  add(foldedSurface(), body);

  const blade = roundedRect(4.95, 5.44, .34);
  blade.holes.push(...marks);
  const panel = add(extrude(blade, .47, .055), body, 2.7, 2.77, -.98);
  panel.rotation.y = -.32;
  panel.rotation.z = -.092;

  const baseShape = roundedRect(6.74, 3.87, .29);
  const base = add(extrude(baseShape, .39, .07), body, 1.06, .208, -1.05);
  base.rotation.set(-Math.PI / 2, 0, -.115);
  const leaf = add(extrude(roundedRect(3.58, 2.42, .28), .28, .055), body, 2.12, .425, 1.77);
  leaf.rotation.set(-Math.PI / 2 + .115, 0, -.22);

  const splinter = add(extrude(roundedRect(1.02, 3.8, .22), .52, .068), body, -4.46, 1.92, .43);
  splinter.rotation.set(-.095, -.26, -.14);
}
