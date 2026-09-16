import { dispatchNotification } from '../notifications/notifications.service';
import type { UserRole } from '../auth/auth.types';

interface AppointmentForNotification {
  id: string;
  scheduledAt: Date;
  durationMinutes: number;
  patientUserId: string;
  patientFirstName: string;
  patientLastName: string;
  patientEmail: string;
  doctorUserId: string;
  doctorFirstName: string;
  doctorLastName: string;
  doctorEmail: string;
}

function formatDateTime(date: Date): string {
  return date.toLocaleString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export async function notifyAppointmentBooked(appointment: AppointmentForNotification): Promise<void> {
  const when = formatDateTime(appointment.scheduledAt);

  await dispatchNotification({
    userId: appointment.patientUserId,
    type: 'APPOINTMENT_CONFIRMED',
    title: 'Appointment booked',
    message: `Your appointment with Dr. ${appointment.doctorLastName} is confirmed for ${when}.`,
    email: {
      to: appointment.patientEmail,
      subject: 'Your appointment is confirmed',
      html: `<p>Hi ${appointment.patientFirstName},</p><p>Your appointment with <strong>Dr. ${appointment.doctorFirstName} ${appointment.doctorLastName}</strong> is confirmed for <strong>${when}</strong>.</p><p>See you then!</p>`,
      text: `Hi ${appointment.patientFirstName}, your appointment with Dr. ${appointment.doctorFirstName} ${appointment.doctorLastName} is confirmed for ${when}.`,
    },
  });

  await dispatchNotification({
    userId: appointment.doctorUserId,
    type: 'APPOINTMENT_CONFIRMED',
    title: 'New appointment booked',
    message: `${appointment.patientFirstName} ${appointment.patientLastName} booked an appointment for ${when}.`,
  });
}

export async function notifyAppointmentCancelled(
  appointment: AppointmentForNotification,
  cancelledByRole: UserRole,
  reason?: string,
): Promise<void> {
  const when = formatDateTime(appointment.scheduledAt);
  const reasonText = reason ? ` Reason given: "${reason}."` : '';

  await dispatchNotification({
    userId: appointment.patientUserId,
    type: 'APPOINTMENT_CANCELLED',
    title: 'Appointment cancelled',
    message: `Your appointment scheduled for ${when} has been cancelled.${reasonText}`,
    email: {
      to: appointment.patientEmail,
      subject: 'Your appointment has been cancelled',
      html: `<p>Hi ${appointment.patientFirstName},</p><p>Your appointment with Dr. ${appointment.doctorLastName} scheduled for <strong>${when}</strong> has been cancelled.${reasonText}</p>`,
      text: `Hi ${appointment.patientFirstName}, your appointment scheduled for ${when} has been cancelled.${reasonText}`,
    },
  });

  if (cancelledByRole !== 'DOCTOR') {
    await dispatchNotification({
      userId: appointment.doctorUserId,
      type: 'APPOINTMENT_CANCELLED',
      title: 'Appointment cancelled',
      message: `The appointment with ${appointment.patientFirstName} ${appointment.patientLastName} scheduled for ${when} was cancelled.`,
    });
  }
}