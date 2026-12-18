import { z } from 'zod';

export const createCustomerSchema = z.object({
  name: z.string().trim().min(2, 'Customer or site name is required').max(140),
  companyName: z.string().trim().max(140).optional(),
  email: z.string().trim().email('Invalid email').optional().or(z.literal('')),
  phone: z.string().trim().max(32).optional(),
  addressLine1: z.string().trim().max(255).optional(),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().max(100).optional(),
  postalCode: z.string().trim().max(24).optional(),
  country: z.string().trim().max(64).optional(),
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
  geofenceRadiusM: z.coerce.number().int().min(25).max(5000).default(150),
  notes: z.string().trim().max(2000).optional(),
});

export const updateCustomerSchema = createCustomerSchema.partial();

export const createAssignmentSchema = z.object({
  title: z.string().trim().min(3, 'Assignment title is required').max(160),
  description: z.string().trim().max(2000).optional(),
  customerId: z.string().uuid('Select a valid customer'),
  assigneeId: z.string().uuid().optional().or(z.literal('')),
  teamId: z.string().uuid().optional().or(z.literal('')),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
  scheduledStart: z.string().datetime({ offset: true }).optional().or(z.literal('')),
  scheduledEnd: z.string().datetime({ offset: true }).optional().or(z.literal('')),
  dueAt: z.string().datetime({ offset: true }).optional().or(z.literal('')),
});

export const updateAssignmentSchema = createAssignmentSchema.partial();

export const updateAssignmentStatusSchema = z.object({
  status: z.enum(['PENDING', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']),
});

export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;
export type UpdateCustomerInput = z.infer<typeof updateCustomerSchema>;
export type CreateAssignmentInput = z.infer<typeof createAssignmentSchema>;
export type UpdateAssignmentInput = z.infer<typeof updateAssignmentSchema>;
export type UpdateAssignmentStatusInput = z.infer<typeof updateAssignmentStatusSchema>;
