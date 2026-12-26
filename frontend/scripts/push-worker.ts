import { resolve } from 'node:path';
import type { Plugin } from 'vite';

export const pushWorkerEntry = 'src/lib/push/serviceWorker.ts';
export const pushWorkerFileName = 'sw.js';

export function pushWorker(): Plugin {
  return {
    name: 'ovc-push-worker',
    apply: (_config, environment): boolean => environment.command === 'build' || environment.isPreview === true,
    buildStart(): void {
      this.emitFile({
        type: 'chunk',
        id: resolve(import.meta.dirname, '..', pushWorkerEntry),
        fileName: pushWorkerFileName,
      });
    },
    generateBundle(_options, bundle): void {
      const chunk = bundle[pushWorkerFileName];
      if (chunk?.type !== 'chunk' || chunk.imports.length > 0 || chunk.dynamicImports.length > 0) {
        this.error('sw.js must be a standalone worker with no chunk imports');
      }
    },
    configurePreviewServer(server): void {
      server.middlewares.use((request, response, next) => {
        if (request.url?.split('?', 1)[0] === `/${pushWorkerFileName}`) {
          response.setHeader('Cache-Control', 'no-cache');
        }
        next();
      });
    },
  };
}
