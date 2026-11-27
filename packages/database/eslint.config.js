import base from '@cecaw/config/eslint';

export default [
  ...base,
  {
    // Scripts d'administration en ligne de commande : la sortie console est leur interface.
    files: ['scripts/**/*.ts', 'prisma/**/*.ts'],
    rules: { 'no-console': 'off' },
  },
];
