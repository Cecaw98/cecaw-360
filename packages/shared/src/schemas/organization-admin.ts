import { z } from 'zod';
export const agencyCreateSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(2)
      .max(30)
      .regex(
        /^[A-Z0-9][A-Z0-9_-]+$/,
        'Code : majuscules, chiffres, tirets et underscores uniquement.',
      ),
    name: z.string().trim().min(3).max(150),
    regionId: z.uuid(),
    city: z.string().trim().max(120).optional(),
    address: z.string().trim().max(300).optional(),
    reason: z.string().trim().min(5).max(1000),
  })
  .strict();
export type AgencyCreateInput = z.infer<typeof agencyCreateSchema>;
