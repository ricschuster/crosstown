import type { Plugin } from 'vite';
import { runnerImport } from 'vite';
import { configDefaults, defineConfig } from 'vitest/config';
// @ts-ignore Node's types are not a dependency, and one call does not earn them one.
import { execSync } from 'node:child_process';
import { version } from './package.json' with { type: 'json' };

/** The commit this was built from, so a bug report names a build. */
function commit(): string {
  try {
    return String(execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })).trim();
  } catch {
    return 'no commit'; // built from a download rather than a checkout
  }
}

/**
 * What is copied out of `public/` and never passes through the bundle.
 *
 * Listed by hand, which is safe here and not safe for the built assets: these
 * names are ours and stable, where Vite hashes everything it emits. Reading
 * the directory instead would want `@types/node`, which the project does not
 * have and does not otherwise need.
 */
const PUBLIC_FILES = [
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
];

/**
 * Emit a service worker that precaches whatever the build actually produced
 * (#98).
 *
 * Written here rather than pulled in as a plugin dependency, because the whole
 * job is "list the files and cache them" and a dependency for that is a
 * dependency to keep up to date. The list has to be generated: Vite hashes the
 * filenames, so a hand-written one is stale the first time anything changes.
 *
 * The strategy is deliberately plain. Everything in the build is precached on
 * install, and every request is served from the cache with the network as the
 * fallback. This is a game made of static files with no backend and no live
 * data: there is nothing that can go stale except the game itself, and a new
 * build gets a new cache name and takes over on the next visit.
 */
function serviceWorker(): Plugin {
  return {
    name: 'crosstown-service-worker',
    apply: 'build',
    // After the HTML plugin, or `index.html` is not in the bundle yet and the
    // one thing a player always asks for is the one thing not precached.
    enforce: 'post',
    generateBundle(_options, bundle) {
      // Everything the build produced, plus the static files copied out of
      // `public/`. `./` is the navigation request and is not the same cache
      // entry as `./index.html`, so both are listed.
      const files = [
        './',
        ...Object.keys(bundle).map((name) => `./${name}`),
        ...PUBLIC_FILES,
      ];
      // Named after the contents, so a build that changed nothing does not
      // evict a cache that is already correct, and one that did takes over.
      const version = hash(files.join('|'));

      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: workerSource(version, files),
      });
    },
  };
}

/**
 * Generate Kestrel Bay once, here, and ship it (ADR-0014).
 *
 * Every visitor used to generate the same city for themselves, which was
 * nearly all of the wait. The file is made fresh by every build and never
 * checked in, so it cannot disagree with `generate.ts`, and it is named after
 * its contents like everything else the build emits, so the service worker
 * above precaches it without being told.
 *
 * The page carries a preload link to it, which starts the download alongside
 * the script instead of after it, and is also how `main.ts` finds it.
 */
function shippedCity(): Plugin {
  let size = 0;
  return {
    name: 'crosstown-shipped-city',
    apply: 'build',
    async buildStart() {
      const from = <T>(path: string) => runnerImport<T>(path, { configFile: false, logLevel: 'error' });
      const [{ module: made }, { module: packed }, { module: constants }] = await Promise.all([
        from<typeof import('./src/game/city/generate')>('./src/game/city/generate.ts'),
        from<typeof import('./src/game/city/pack')>('./src/game/city/pack.ts'),
        from<typeof import('./src/game/constants')>('./src/game/constants.ts'),
      ]);
      const bytes = packed.packCity(made.generateCity(constants.CITY_SEED));
      const zipped = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
      const source = new Uint8Array(await new Response(zipped).arrayBuffer());
      size = source.length;
      this.emitFile({ type: 'asset', name: 'kestrel-bay.bin', source });
    },
    transformIndexHtml: {
      order: 'post',
      handler(_html, { bundle }) {
        const file = Object.keys(bundle ?? {}).find((name) => name.includes('kestrel-bay'));
        if (!file) throw new Error('The build made no city');
        const attrs = { id: 'city', rel: 'preload', as: 'fetch', crossorigin: '', href: `./${file}`, 'data-size': `${size}` };
        return [{ tag: 'link', attrs, injectTo: 'head' }];
      },
    },
  };
}

/** A short, stable digest of a string. Not a security hash; a cache name. */
function hash(text: string): string {
  let value = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 0x01000193) >>> 0;
  }
  return value.toString(36);
}

function workerSource(version: string, files: string[]): string {
  return `// Generated by vite.config.ts. Do not edit: it is rewritten every build.
const CACHE = 'crosstown-${version}';
const FILES = ${JSON.stringify(files, null, 2)};

self.addEventListener('install', (event) => {
  // Take over straight away rather than waiting for every tab to close: this
  // is a single-page game, and a player who reloads expects the new build.
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then((hit) => {
      if (hit) return hit;
      // A navigation with a query string - \`?renderer=city\`, which is a link
      // the README hands out - is not the same cache entry as \`./\`, so a
      // bookmarked one would fail offline. Any navigation falls back to the
      // page itself; the query string is read from \`location\` afterwards.
      if (event.request.mode === 'navigate') {
        return caches.match('./index.html').then((page) => page || fetch(event.request));
      }
      return fetch(event.request);
    }),
  );
});
`;
}

// base: './' keeps asset URLs relative so the built site works from any
// subpath (e.g. GitHub Pages) without extra config.
export default defineConfig({
  base: './',
  server: { open: false },
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __APP_COMMIT__: JSON.stringify(commit()),
  },
  plugins: [shippedCity(), serviceWorker()],
  build: {
    rolldownOptions: {
      treeshake: {
        // The city's modules only define things. Saying so lets the bundler
        // drop the generator, and the tables of props it reads, from a game
        // that is sent the finished city.
        moduleSideEffects: (id) => !id.includes('/src/game/city/'),
      },
    },
  },
  test: {
    // Blank in tests otherwise, and `hudstyle.test.ts` reads the menus' copy of the
    // HUD's colours out of it.
    css: { include: [/style\.css/] },
    // A save now survives within a process (#101), which is right for a tab
    // and wrong for a test runner. This gives every test a fresh one.
    setupFiles: ['./src/test-setup.ts'],
    // Agents check the repo out again under `.claude/worktrees/`, and without
    // this every one of them is a second copy of the suite in the same run.
    exclude: [...configDefaults.exclude, '.claude/**'],
  },
});
