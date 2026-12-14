import { cp, writeFile, readdir } from 'node:fs/promises';

// These include runtime-loaded gallery assets and parser-blocking scripts
// that Vite cannot discover from HTML imports alone.
await cp('assets', 'dist/assets', { recursive: true });
await cp('portfolio-demo', 'dist/portfolio-demo', { recursive: true });
// Runtime fetches in the Alana case resolve relative to the document.
for (const entry of await readdir('portfolio-demo')) {
  if (entry !== 'index.html') await cp(`portfolio-demo/${entry}`, `dist/work/alana-platform/${entry}`, { recursive: true });
}

const aliases = {
  'test-home-2': '/',
  'test-home': '/',
  'test-2': '/work/tidalhaus/',
  'test-3': '/work/copilot-agent-builder/',
  'portfolio-demo': '/work/alana-platform/',
};
for (const [alias, target] of Object.entries(aliases)) {
  await writeFile(`dist/${alias}/index.html`, `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex,follow"><link rel="icon" href="/assets/img/favicon.svg" type="image/svg+xml"><link rel="canonical" href="https://mdprdesign.com${target}"><meta http-equiv="refresh" content="0;url=${target}"><title>Redirecting — Marcel Rosa</title></head><body><a href="${target}">Continue to the portfolio</a><script>location.replace(${JSON.stringify(target)} + location.search + location.hash)</script></body></html>`);
}
const urls = ['/', '/work/copilot-agent-builder/', '/work/tidalhaus/', '/work/alana-platform/', '/work/alana-design-system/'];
await writeFile('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(url => `<url><loc>https://mdprdesign.com${url}</loc></url>`).join('')}</urlset>`);
await writeFile('dist/robots.txt', 'User-agent: *\nAllow: /\nSitemap: https://mdprdesign.com/sitemap.xml\n');
await writeFile('dist/CNAME', 'mdprdesign.com\n');
await writeFile('dist/.nojekyll', '');

// Presentation media and the linked interactive prototype are loaded at runtime.
await cp('presentations/deel/presentation/media', 'dist/presentations/deel/presentation/media', { recursive: true });
await cp('prototypes/sheet-extraction', 'dist/prototypes/sheet-extraction', { recursive: true });
await cp('prototypes/alana-platform', 'dist/prototypes/alana-platform', { recursive: true });
await cp('prototypes/task-placement', 'dist/prototypes/task-placement', { recursive: true });
