import { dispatchNotification } from '../notifications/notifications.service';
import type { UserRole } from '../auth/auth.types';

interface AppointmentForNotification {
  id: string;
  scheduledAt: Date;
  durationMinutes: number;
  patientFirstName: string;
  patientLastName: string;
  doctorUserId: string;
  doctorFirstName: string;
  doctorLastName: string;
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
    userId: appointment.doctorUserId,
    type: 'APPOINTMENT_CONFIRMED',
    title: 'New appointment booked',
    message: `${appointment.patientFirstName} ${appointment.patientLastName} has been booked in for ${when}.`,
  });
}

export async function notifyAppointmentCancelled(
  appointment: AppointmentForNotification,
  cancelledByRole: UserRole,
  reason?: string,
): Promise<void> {
  const when = formatDateTime(appointment.scheduledAt);
  const reasonText = reason ? ` Reason given: "${reason}."` : '';

  if (cancelledByRole !== 'DOCTOR') {
    await dispatchNotification({
      userId: appointment.doctorUserId,
      type: 'APPOINTMENT_CANCELLED',
      title: 'Appointment cancelled',
      message: `The appointment with ${appointment.patientFirstName} ${appointment.patientLastName} scheduled for ${when} was cancelled.${reasonText}`,
    });
  }
}

export async function notifyAppointmentRescheduled(
  appointment: AppointmentForNotification,
  movedByRole: UserRole,
  previousScheduledAt: Date,
): Promise<void> {
  if (movedByRole === 'DOCTOR') return; // the doctor moved it, so they already know

  await dispatchNotification({
    userId: appointment.doctorUserId,
    type: 'APPOINTMENT_REMINDER',
    title: 'Appointment moved',
    message: `The appointment with ${appointment.patientFirstName} ${appointment.patientLastName} was moved from ${formatDateTime(previousScheduledAt)} to ${formatDateTime(appointment.scheduledAt)}. Please confirm the new time.`,
  });
}
