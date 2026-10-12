export const userRoleValues = [
  'PATIENT',
  'DOCTOR',
  'ADMIN',
  'RECEPTIONIST',
  'PHARMACIST',
  'LAB_TECHNICIAN',
  'NURSE',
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
  'LAB_RESULT',
  'PRESCRIPTION_READY',
  'LOW_STOCK',
  'WORKFLOW_UPDATE',
  'FOLLOW_UP_REMINDER',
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

export const paymentRequestStatusValues = ['PENDING', 'SUCCESS', 'FAILED'] as const;

export const prescriptionStatusValues = [
  'PENDING',
  'PROCESSING',
  'DISPENSED',
  'PARTIALLY_DISPENSED',
  'UNAVAILABLE',
  'CANCELLED',
] as const;

export const labOrderStatusValues = [
  'REQUESTED',
  'SAMPLE_COLLECTED',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
] as const;

export const auditActionValues = ['CREATE', 'READ', 'UPDATE', 'DELETE'] as const;

export const triagePriorityValues = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;
export const queueStatusValues = ['WAITING', 'CALLED', 'IN_CONSULTATION', 'COMPLETED', 'CANCELLED'] as const;