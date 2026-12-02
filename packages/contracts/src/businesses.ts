import { z } from 'zod';

export const BusinessTypeEnum = z.enum([
  'shop',
  'lounge',
  'supermarket',
  'stationery',
  'laundry',
  'gym',
  'barbershop_male',
  'salon_female',
]);

export type BusinessType = z.infer<typeof BusinessTypeEnum>;

export const CreateBusinessSchema = z.object({
  campusId: z.string().uuid(),
  name: z.string().min(2).max(100),
  description: z.string().max(500).optional(),
  type: BusinessTypeEnum.default('shop'),
});

export type CreateBusinessDto = z.infer<typeof CreateBusinessSchema>;

export const BusinessQuerySchema = z.object({
  campusId: z.string().uuid().optional(),
  type: BusinessTypeEnum.optional(),
  status: z.enum(['pending', 'verified', 'rejected', 'suspended']).optional().default('verified'),
  search: z.string().optional(),
  limit: z.coerce.number().min(1).max(100).default(20),
  cursor: z.string().uuid().optional(),
});

export type BusinessQueryDto = z.infer<typeof BusinessQuerySchema>;
