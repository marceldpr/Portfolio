// Run after replacing gallery source covers or the folding mesh. Requires ffmpeg and cwebp.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { spawnSync } from 'node:child_process';
const covers = {
  copilot: 'assets/img/copilot-cover-hq.avif',
  tidalhaus: 'assets/img/tidalhaus-cover-hq.avif',
  'alana-platform': 'portfolio-demo/assets/alana-cover-poster.jpg',
  'alana-design-system': 'assets/img/alana-ds/design-system-hero.avif',
  'ui-forge': 'assets/img/uif_00.avif',
};
const directory = 'assets/work-gallery/posters';
await mkdir(directory, { recursive: true });
const previews = {};
function encode(source, width, quality, output) {
  const result = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', source, '-frames:v', '1',
    '-vf', `scale=min(${width}\\,iw):-2`, '-c:v', 'png', '-f', 'image2pipe', 'pipe:1'],
    { maxBuffer: 16 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(result.stderr.toString());
  const webp = spawnSync('cwebp', ['-quiet', '-q', String(quality), '-o', output === 'pipe:1' ? '-' : output, '--', '-'],
    { input: result.stdout, maxBuffer: 16 * 1024 * 1024 });
  if (webp.status !== 0) throw new Error(webp.stderr.toString());
  return webp.stdout;
}
for (const [name, source] of Object.entries(covers)) {
  const path = `${directory}/${name}.webp`;
  encode(source, 1200, 88, path);
  previews[`/${path}`] = `data:image/webp;base64,${encode(source, 96, 65, 'pipe:1').toString('base64')}`;
  console.log(path, (await readFile(path)).length);
}
await writeFile('test-home/work/content/previews.json', JSON.stringify(previews, null, 2) + '\n');
const mesh = 'assets/work-gallery/vertex_animation_textures1_mesh.fbx';
await writeFile(`${mesh}.gz.bin`, gzipSync(await readFile(mesh), { level: 9 }));
