import { defineConfig } from 'vite';

export default defineConfig({
  root: '.',
  publicDir: false,
  server: {
    port: 3333,
  },
  plugins: [
    {
      name: 'clean-urls',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const url = req.url.split('?')[0];
          // If path has no extension and doesn't end with /, add trailing slash
          // so Vite resolves work/alana-platform → work/alana-platform/index.html
          if (!url.startsWith('/@') && !url.endsWith('/') && !url.includes('.')) {
            req.url = url + '/';
          }
          next();
        });
      },
    },
  ],
  build: {
    rollupOptions: {
      input: {
        main: 'index.html',
        deelPresentation: 'presentations/deel/index.html',
        deelPresentationLegacy: 'presentations/deel/presentation/index.html',
        testHome: 'test-home/index.html',
        testHome2: 'test-home-2/index.html',
        caseFormatTest: 'test/index.html',
        caseEditorialTest: 'test-2/index.html',
        copilotEditorialTest: 'test-3/index.html',
        alana: 'work/alana-platform/index.html',
        copilot: 'work/copilot-agent-builder/index.html',
        alanaDS: 'work/alana-design-system/index.html',
        uiForge: 'work/ui-forge/index.html',
        tidalhaus: 'work/tidalhaus/index.html',
      },
    },
  },
});
