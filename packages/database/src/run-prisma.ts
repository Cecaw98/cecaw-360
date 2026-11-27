// Lance la CLI Prisma locale avec des arguments fixes (jamais issus d'une saisie utilisateur).
import { spawnSync } from 'node:child_process';

export function runPrisma(args: readonly string[], env: NodeJS.ProcessEnv): number {
  const isWin = process.platform === 'win32';
  // Sous Windows, pnpm est un script .cmd : il faut passer par le shell, avec une commande unique.
  const res = isWin
    ? spawnSync(['pnpm', 'exec', 'prisma', ...args].join(' '), {
        stdio: 'inherit',
        shell: true,
        env,
      })
    : spawnSync('pnpm', ['exec', 'prisma', ...args], { stdio: 'inherit', env });
  return res.status ?? 1;
}
