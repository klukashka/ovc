import { dirname, relative, resolve } from 'node:path';

import { defineConfig, loadEnv, type Plugin } from 'vite';

import { frontendConfiguration } from './vite.config.ts';

const root = import.meta.dirname;
const outputRoot = resolve(root, 'test-results/deployment');
const fixtureDirectory = resolve(outputRoot, 'push-fixture');

const replacements = new Map([
  [resolve(root, 'src/lib/push/pushDevice.ts'), resolve(root, 'src/lib/push/pushDevice.fixture.ts')],
  [resolve(root, 'src/lib/push/pushLifecycleEntry.ts'), resolve(root, 'src/lib/push/pushLifecycleEntry.fixture.ts')],
]);

function isolatePushFixture(preview: boolean): Plugin {
  return {
    name: 'ovc-synthetic-push-only',
    enforce: 'pre',
    resolveId(source, importer): string | null {
      if (importer === undefined || !source.startsWith('.')) return null;
      return replacements.get(resolve(dirname(importer), source)) ?? null;
    },
    configResolved(config): void {
      const output = relative(outputRoot, resolve(root, config.build.outDir));
      if (preview && (config.preview.host !== '127.0.0.1' || config.preview.https == null)) {
        throw new Error('the synthetic push preview must bind HTTPS to loopback');
      }
      if (!/^push-fixture(?:-[a-zA-Z0-9]+)?$/u.test(output)) {
        throw new Error('the synthetic push build must use a dedicated fixture directory');
      }
    },
    generateBundle(_options, bundles): void {
      const modules = Object.values(bundles).flatMap((bundle) => (bundle.type === 'chunk' ? bundle.moduleIds : []));
      if (
        modules.some((id) => replacements.has(id)) ||
        ![...replacements.values()].every((id) => modules.includes(id))
      ) {
        this.error('the push fixture must use only the synthetic browser adapter and lifecycle');
      }
    },
  };
}

export default defineConfig(({ command, mode, isPreview }) => {
  if (command !== 'build' && !isPreview) {
    throw new Error('the synthetic push fixture supports only build and preview');
  }
  const environment = loadEnv(mode, root, 'OVC_FRONTEND_');
  if (isPreview) {
    const api = new URL(environment.OVC_FRONTEND_API_TARGET ?? '');
    if (
      api.pathname !== '/' ||
      api.search !== '' ||
      api.hash !== '' ||
      api.username !== '' ||
      api.password !== '' ||
      api.protocol !== 'http:' ||
      api.hostname !== '127.0.0.1' ||
      !environment.OVC_FRONTEND_PREVIEW_CERTIFICATE ||
      !environment.OVC_FRONTEND_PREVIEW_PRIVATE_KEY
    ) {
      throw new Error('the synthetic push preview requires loopback HTTPS and a loopback API');
    }
  }
  const config = frontendConfiguration(mode, environment);
  const relayAddress = environment.OVC_FRONTEND_PUSH_FAULT_RELAY;
  let pushProxy = {};
  if (isPreview && relayAddress !== undefined) {
    const relay = new URL(relayAddress);
    if (
      relay.origin !== relayAddress ||
      relay.protocol !== 'http:' ||
      relay.hostname !== '127.0.0.1' ||
      relay.port === ''
    ) {
      throw new Error('the synthetic push fault relay must bind to loopback');
    }
    pushProxy = { '^/api/v1/push/subscription$': { target: relay.origin, changeOrigin: false } };
  }
  return {
    ...config,
    preview: { ...config.preview, proxy: { ...pushProxy, ...config.preview?.proxy } },
    build: {
      ...config.build,
      outDir: fixtureDirectory,
      manifest: false,
      rolldownOptions: {
        ...config.build?.rolldownOptions,
        input: [resolve(root, 'index.html'), resolve(root, 'e2e/push-locks.fixture.html')],
      },
    },
    plugins: [
      ...(config.plugins ?? []).filter(
        (plugin) =>
          !plugin ||
          typeof plugin !== 'object' ||
          !('name' in plugin) ||
          !['ovc-move-build-manifest', 'ovc-write-module-graph', 'ovc-push-worker'].includes(plugin.name),
      ),
      isolatePushFixture(isPreview === true),
    ],
  };
});
