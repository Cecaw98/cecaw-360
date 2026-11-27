// Seuils métier configurables (D-005) : valeur en base (ThresholdSetting), sinon valeur
// provisoire par défaut définie dans @cecaw/shared.
import type { PrismaClient } from '@cecaw/database';
import { THRESHOLDS, type ThresholdCode } from '@cecaw/shared';

export async function thresholdValue(prisma: PrismaClient, code: ThresholdCode): Promise<number> {
  const setting = await prisma.thresholdSetting.findUnique({ where: { code } });
  return setting?.value ?? THRESHOLDS[code].defaultValue;
}
