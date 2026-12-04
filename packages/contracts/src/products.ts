import { z } from 'zod';

export const CreateProductSchema = z.object({
  categoryId: z.string().uuid().optional(),
  name: z.string().min(2).max(100),
  description: z.string().max(500).optional(),
  imageUrl: z.string().trim().min(1, 'Item photo is required'),
  priceMinor: z.coerce.number().int().nonnegative('Price cannot be negative'),
  currency: z.string().length(3).default('ETB'),
  stockQuantity: z.number().int().nonnegative().optional(),
  isAvailable: z.boolean().default(true),
});

export type CreateProductDto = z.infer<typeof CreateProductSchema>;

export const UpdateProductPhotoSchema = z.object({
  imageUrl: z.string().trim().min(1, 'Item photo is required'),
});

export type UpdateProductPhotoDto = z.infer<typeof UpdateProductPhotoSchema>;

export const ProductQuerySchema = z.object({
  businessId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
  search: z.string().optional(),
  limit: z.coerce.number().min(1).max(100).default(30),
  cursor: z.string().uuid().optional(),
});

export type ProductQueryDto = z.infer<typeof ProductQuerySchema>;
