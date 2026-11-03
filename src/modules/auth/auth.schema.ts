import { z } from 'zod';

export const createStaffSchema = z
  .object({
    email: z.string().email(),
    password: z.string().min(8, 'Password must be at least 8 characters'),
    firstName: z.string().min(1),
    lastName: z.string().min(1),
    phone: z.string().min(7),
    role: z.enum(['DOCTOR', 'ADMIN', 'RECEPTIONIST', 'PHARMACIST', 'LAB_TECHNICIAN']),
    specialty: z.string().optional(),
    licenseNumber: z.string().optional(),
    consultationFee: z.number().positive().optional(),
  })
  .refine((data) => data.role !== 'DOCTOR' || (data.specialty && data.licenseNumber), {
    message: 'specialty and licenseNumber are required when role is DOCTOR',
    path: ['specialty'],
  });

// Maps the portal chosen on the login screen to the staff roles allowed to
// log in through it. Patients are hospital records and never log in.
export const MODULE_ROLE_MAP = {
  DOCTOR:       ['DOCTOR'],
  ADMIN:        ['ADMIN'],
  RECEPTIONIST: ['RECEPTIONIST'],
  PHARMACY:     ['PHARMACIST'],
  LABORATORY:   ['LAB_TECHNICIAN'],
} as const;

export type LoginModule = keyof typeof MODULE_ROLE_MAP;

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1, 'Password is required'),
  module: z.enum(['DOCTOR', 'ADMIN', 'PHARMACY', 'LABORATORY', 'RECEPTIONIST']).optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8, 'Password must be at least 8 characters'),
});

export type CreateStaffInput = z.infer<typeof createStaffSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
