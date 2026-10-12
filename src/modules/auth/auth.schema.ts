import { z } from 'zod';
import { genderValues } from '../../db/schema/enums';

export const registerPatientSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  phone: z.string().min(7),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'dateOfBirth must be in YYYY-MM-DD format'),
  gender: z.enum(genderValues),
  address: z.string().optional(),
});

export const createStaffSchema = z
  .object({
    email: z.string().email(),
    password: z.string().min(8, 'Password must be at least 8 characters'),
    firstName: z.string().min(1),
    lastName: z.string().min(1),
    phone: z.string().min(7),
    role: z.enum(['DOCTOR', 'NURSE', 'ADMIN', 'RECEPTIONIST', 'PHARMACIST', 'LAB_TECHNICIAN']),
    specialty: z.string().optional(),
    licenseNumber: z.string().optional(),
    consultationFee: z.number().positive().optional(),
  })
  .refine((data) => data.role !== 'DOCTOR' || (data.specialty && data.licenseNumber), {
    message: 'specialty and licenseNumber are required when role is DOCTOR',
    path: ['specialty'],
  });

// Maps the module the client selected to the backend roles that are allowed
// to log in via that portal. Sent as an optional field so existing clients
// without module selection still work.
export const MODULE_ROLE_MAP = {
  PATIENT:      ['PATIENT'],
  DOCTOR:       ['DOCTOR'],
  NURSE:        ['NURSE'],
  ADMIN:        ['ADMIN'],
  RECEPTIONIST: ['RECEPTIONIST'],
  PHARMACY:     ['PHARMACIST'],
  LABORATORY:   ['LAB_TECHNICIAN'],
} as const;

export type LoginModule = keyof typeof MODULE_ROLE_MAP;

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1, 'Password is required'),
  module: z.enum(['PATIENT', 'DOCTOR', 'NURSE', 'ADMIN', 'PHARMACY', 'LABORATORY', 'RECEPTIONIST']).optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8, 'Password must be at least 8 characters'),
});

export type RegisterPatientInput = z.infer<typeof registerPatientSchema>;
export type CreateStaffInput = z.infer<typeof createStaffSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
