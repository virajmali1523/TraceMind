import { z } from 'zod';

export const uuidSchema = z.string().uuid('Invalid identifier format');

export const coordinatesSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  sortBy: z.string().trim().max(50).optional(),
  sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
});

export type CoordinatesInput = z.infer<typeof coordinatesSchema>;
export type PaginationQueryInput = z.infer<typeof paginationQuerySchema>;
