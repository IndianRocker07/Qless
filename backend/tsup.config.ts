import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/worker.ts', 'src/migrate.ts', 'src/seed/index.ts'],
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  // shared is TypeScript source; bundle it into the API output
  noExternal: ['@qless/shared'],
});
