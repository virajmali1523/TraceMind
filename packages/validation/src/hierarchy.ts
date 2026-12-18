import { z } from 'zod';
import { passwordPolicySchema } from './auth';

export const createWorkforceUserSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
  firstName: z.string().trim().min(2, 'First name is required').max(60),
  lastName: z.string().trim().min(2, 'Last name is required').max(60),
  role: z.enum(['TEAM_LEADER', 'FIELD_AGENT']),
  password: passwordPolicySchema,
  phone: z.string().trim().max(32).optional(),
  employeeCode: z.string().trim().max(40).optional(),
  jobTitle: z.string().trim().max(80).optional(),
  teamId: z.string().uuid().optional(),
});

export const createTeamSchema = z.object({
  name: z.string().trim().min(2, 'Team name is required').max(100),
  region: z.string().trim().max(100).optional(),
  description: z.string().trim().max(255).optional(),
  leaderId: z.string().uuid().optional(),
});

export const reassignTeamMemberSchema = z.object({
  userId: z.string().uuid(),
  targetTeamId: z.string().uuid(),
});

export type CreateWorkforceUserInput = z.infer<typeof createWorkforceUserSchema>;
export type CreateTeamInput = z.infer<typeof createTeamSchema>;
export type ReassignTeamMemberInput = z.infer<typeof reassignTeamMemberSchema>;
