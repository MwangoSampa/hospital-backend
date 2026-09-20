export const userRoleValues = [
  'PATIENT',
  'DOCTOR',
  'ADMIN',
  'RECEPTIONIST',
  'PHARMACIST',
  'LAB_TECHNICIAN',
] as const;

export const genderValues = ['MALE', 'FEMALE', 'OTHER'] as const;

export const appointmentStatusValues = [
  'SCHEDULED',
  'CONFIRMED',
  'COMPLETED',
  'CANCELLED',
  'NO_SHOW',
] as const;

export const notificationTypeValues = [
  'APPOINTMENT_REMINDER',
  'APPOINTMENT_CONFIRMED',
  'APPOINTMENT_CANCELLED',
  'GENERAL',
] as const;

export const notificationChannelValues = ['IN_APP', 'EMAIL', 'SMS'] as const;
export const deliveryStatusValues = ['PENDING', 'SENT', 'FAILED'] as const;

export const invoiceStatusValues = [
  'UNPAID',
  'PARTIALLY_PAID',
  'PAID',
  'CANCELLED',
] as const;

export const paymentMethodValues = [
  'CASH',
  'CARD',
  'MOBILE_MONEY',
  'INSURANCE',
] as const;

export const mobileMoneyProviderValues = ['AIRTEL_MONEY', 'MTN_MONEY'] as const;

export const paymentRequestStatusValues = ['PENDING', 'APPROVED', 'DECLINED'] as const;

export const prescriptionStatusValues = ['PENDING', 'DISPENSED', 'CANCELLED'] as const;

export const labOrderStatusValues = [
  'ORDERED',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
] as const;

export const auditActionValues = ['CREATE', 'READ', 'UPDATE', 'DELETE'] as const;