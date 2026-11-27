// Build de production de l'API : un bundle ESM unique (esbuild).
// Les paquets du monorepo (@cecaw/*, sources TypeScript) sont intégrés au bundle ;
// les dépendances npm restent externes et sont résolues depuis node_modules.
import { build } from 'esbuild';

const externalNpm = {
  name: 'external-npm',
  setup(b) {
    b.onResolve({ filter: /^[^./]/ }, (args) => {
      if (args.path.startsWith('@cecaw/') || args.path.startsWith('node:')) return undefined;
      return { path: args.path, external: true };
    });
  },
};

await build({
  entryPoints: ['src/server.ts'],
  outfile: 'dist/server.js',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  sourcemap: true,
  plugins: [externalNpm],
  logLevel: 'info',
  // Le client Prisma généré utilise __dirname et import.meta.url.
  banner: {
    js: "import { createRequire as __cecawCreateRequire } from 'node:module'; const require = __cecawCreateRequire(import.meta.url);",
  },
});
