import { z } from 'zod';
export const agencyCreateSchema = z
  .object({
    name: z.string().trim().min(3).max(150),
    regionId: z.uuid(),
    city: z.string().trim().max(120).optional(),
    address: z.string().trim().max(300).optional(),
    reason: z.string().trim().min(5).max(1000),
  })
  .strict();
export type AgencyCreateInput = z.infer<typeof agencyCreateSchema>;
