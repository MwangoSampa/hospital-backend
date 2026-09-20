import { relations } from 'drizzle-orm';
import { users } from './users';
import { refreshTokens } from './refreshTokens';
import { patientProfiles } from './patients';
import { doctorProfiles, doctorAvailability } from './doctors';
import { appointments } from './appointments';
import { notifications, notificationDeliveries } from './notifications';
import { invoices, invoiceItems, payments } from './billing';
import { medications, prescriptions, prescriptionItems } from './pharmacy';
import { labTests, labOrders, labOrderItems } from './laboratory';
import { auditLogs } from './auditLogs';

export const usersRelations = relations(users, ({ one, many }) => ({
  patientProfile: one(patientProfiles, {
    fields: [users.id],
    references: [patientProfiles.userId],
  }),
  doctorProfile: one(doctorProfiles, {
    fields: [users.id],
    references: [doctorProfiles.userId],
  }),
  refreshTokens: many(refreshTokens),
  notifications: many(notifications),
  auditLogs: many(auditLogs),
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  actor: one(users, { fields: [auditLogs.actorUserId], references: [users.id] }),
}));

export const refreshTokensRelations = relations(refreshTokens, ({ one }) => ({
  user: one(users, { fields: [refreshTokens.userId], references: [users.id] }),
}));

export const patientProfilesRelations = relations(patientProfiles, ({ one, many }) => ({
  user: one(users, { fields: [patientProfiles.userId], references: [users.id] }),
  appointments: many(appointments),
  invoices: many(invoices),
  prescriptions: many(prescriptions),
  labOrders: many(labOrders),
}));

export const doctorProfilesRelations = relations(doctorProfiles, ({ one, many }) => ({
  user: one(users, { fields: [doctorProfiles.userId], references: [users.id] }),
  availability: many(doctorAvailability),
  appointments: many(appointments),
  prescriptions: many(prescriptions),
  labOrders: many(labOrders),
}));

export const doctorAvailabilityRelations = relations(doctorAvailability, ({ one }) => ({
  doctor: one(doctorProfiles, { fields: [doctorAvailability.doctorId], references: [doctorProfiles.id] }),
}));

export const appointmentsRelations = relations(appointments, ({ one }) => ({
  patient: one(patientProfiles, { fields: [appointments.patientId], references: [patientProfiles.id] }),
  doctor: one(doctorProfiles, { fields: [appointments.doctorId], references: [doctorProfiles.id] }),
}));

export const notificationsRelations = relations(notifications, ({ one, many }) => ({
  user: one(users, { fields: [notifications.userId], references: [users.id] }),
  deliveries: many(notificationDeliveries),
}));

export const notificationDeliveriesRelations = relations(notificationDeliveries, ({ one }) => ({
  notification: one(notifications, { fields: [notificationDeliveries.notificationId], references: [notifications.id] }),
}));

export const invoicesRelations = relations(invoices, ({ one, many }) => ({
  patient: one(patientProfiles, { fields: [invoices.patientId], references: [patientProfiles.id] }),
  appointment: one(appointments, { fields: [invoices.appointmentId], references: [appointments.id] }),
  items: many(invoiceItems),
  payments: many(payments),
}));

export const invoiceItemsRelations = relations(invoiceItems, ({ one }) => ({
  invoice: one(invoices, { fields: [invoiceItems.invoiceId], references: [invoices.id] }),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  invoice: one(invoices, { fields: [payments.invoiceId], references: [invoices.id] }),
}));

export const medicationsRelations = relations(medications, ({ many }) => ({
  prescriptionItems: many(prescriptionItems),
}));

export const prescriptionsRelations = relations(prescriptions, ({ one, many }) => ({
  patient: one(patientProfiles, { fields: [prescriptions.patientId], references: [patientProfiles.id] }),
  doctor: one(doctorProfiles, { fields: [prescriptions.doctorId], references: [doctorProfiles.id] }),
  appointment: one(appointments, { fields: [prescriptions.appointmentId], references: [appointments.id] }),
  items: many(prescriptionItems),
}));

export const prescriptionItemsRelations = relations(prescriptionItems, ({ one }) => ({
  prescription: one(prescriptions, { fields: [prescriptionItems.prescriptionId], references: [prescriptions.id] }),
  medication: one(medications, { fields: [prescriptionItems.medicationId], references: [medications.id] }),
}));

export const labTestsRelations = relations(labTests, ({ many }) => ({
  orderItems: many(labOrderItems),
}));

export const labOrdersRelations = relations(labOrders, ({ one, many }) => ({
  patient: one(patientProfiles, { fields: [labOrders.patientId], references: [patientProfiles.id] }),
  doctor: one(doctorProfiles, { fields: [labOrders.doctorId], references: [doctorProfiles.id] }),
  appointment: one(appointments, { fields: [labOrders.appointmentId], references: [appointments.id] }),
  items: many(labOrderItems),
}));

export const labOrderItemsRelations = relations(labOrderItems, ({ one }) => ({
  labOrder: one(labOrders, { fields: [labOrderItems.labOrderId], references: [labOrders.id] }),
  labTest: one(labTests, { fields: [labOrderItems.labTestId], references: [labTests.id] }),
}));