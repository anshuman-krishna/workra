import { z } from 'zod';

// bcrypt only reads the first 72 bytes, so anything longer would be a promise we don't keep.
const newPassword = z
  .string()
  .min(10, 'password must be at least 10 characters')
  .refine((v) => new TextEncoder().encode(v).length <= 72, 'password is too long');

const personName = z.string().trim().min(1, 'name is required').max(80);
const email = z.string().trim().toLowerCase().max(254).pipe(z.email());

export const signupSchema = z.object({ name: personName, email, password: newPassword });
export const loginSchema = z.object({ email, password: z.string().min(1).max(256) });

export const updateProfileSchema = z.object({
  name: personName.optional(),
  displayName: personName.optional(),
  billingDetails: z.string().trim().max(1000).nullable().optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(256),
  newPassword,
});

export const searchQuerySchema = z.object({ q: z.string().trim().min(2).max(80) });

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
