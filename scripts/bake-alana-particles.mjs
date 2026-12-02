// Regenerate after changing the original Alana SVG or its sampling algorithm.
// Requires Playwright + Chrome. An optional argument resolves Playwright from
// another workspace: node scripts/bake-alana-particles.mjs /path/to/playwright
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)(process.argv[2] || 'playwright');
const source = await readFile(new URL('../portfolio-demo/alana-scroll.js', import.meta.url), 'utf8');
// Run the existing sampler without creating a renderer or starting the scene.
const sampler = source.slice(0, source.lastIndexOf('document.querySelector("[data-alana-cloud]")'))
  + '\nexport const sampleLogo = () => Mf(Us, false);';
const server = createServer((request, response) => {
  response.setHeader('Content-Type', request.url === '/sampler.js' ? 'text/javascript' : 'text/html');
  response.end(request.url === '/sampler.js' ? sampler : '<!doctype html><title>Alana particle baker</title>');
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const { atlas, colors, ...metadata } = await page.evaluate(async () => {
    const { sampleLogo } = await import('/sampler.js');
    const result = await sampleLogo();
    return {
      width: result.atlas.image.width,
      atlas: [...result.atlas.image.data],
      colors: [...result.colors.image.data],
      nodes: result.nodes,
      lengths: result.lengths,
      pathCount: result.pathCount,
      diagnostics: result.diagnostics
    };
  });
  const data = new Float32Array([...atlas, ...colors]);
  await writeFile(new URL('../portfolio-demo/assets/alana-particle-paths.bin', import.meta.url), Buffer.from(data.buffer));
  await writeFile(new URL('../portfolio-demo/assets/alana-particle-paths.json', import.meta.url), JSON.stringify(metadata) + '\n');
  console.log(`Baked ${metadata.pathCount} paths (${data.byteLength} bytes), preserving the original Float32 values.`);
} finally {
  await browser?.close();
  server.close();
}
