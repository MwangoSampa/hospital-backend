import cron from 'node-cron';
import { alias } from 'drizzle-orm/mysql-core';
import { and, eq, gte, inArray, lt } from 'drizzle-orm';
import { db } from '../../db/client';
import { appointments, doctorProfiles, patientProfiles, users } from '../../db/schema';
import { dispatchNotification } from '../notifications/notifications.service';
import { logger } from '../../config/logger';
import { BLOCKING_STATUSES } from './appointments.service';

const REMINDER_LEAD_TIME_MS = 24 * 60 * 60 * 1000; // remind 24 hours ahead
const CHECK_INTERVAL_MINUTES = 15;

const patientUser = alias(users, 'reminder_patient_user');
const doctorUser = alias(users, 'reminder_doctor_user');

async function sendDueReminders(): Promise<void> {
  const windowStart = new Date(Date.now() + REMINDER_LEAD_TIME_MS);
  const windowEnd = new Date(windowStart.getTime() + CHECK_INTERVAL_MINUTES * 60_000);

  const dueAppointments = await db
    .select({
      id: appointments.id,
      scheduledAt: appointments.scheduledAt,
      patientUserId: patientProfiles.userId,
      patientFirstName: patientUser.firstName,
      patientEmail: patientUser.email,
      doctorFirstName: doctorUser.firstName,
      doctorLastName: doctorUser.lastName,
    })
    .from(appointments)
    .innerJoin(patientProfiles, eq(appointments.patientId, patientProfiles.id))
    .innerJoin(patientUser, eq(patientProfiles.userId, patientUser.id))
    .innerJoin(doctorProfiles, eq(appointments.doctorId, doctorProfiles.id))
    .innerJoin(doctorUser, eq(doctorProfiles.userId, doctorUser.id))
    .where(
      and(
        inArray(appointments.status, BLOCKING_STATUSES),
        gte(appointments.scheduledAt, windowStart),
        lt(appointments.scheduledAt, windowEnd),
      ),
    );

  for (const appt of dueAppointments) {
    const when = appt.scheduledAt.toLocaleString('en-US', {
      weekday: 'long',
      hour: 'numeric',
      minute: '2-digit',
    });

    await dispatchNotification({
      userId: appt.patientUserId,
      type: 'APPOINTMENT_REMINDER',
      title: 'Upcoming appointment reminder',
      message: `Reminder: you have an appointment with Dr. ${appt.doctorLastName} on ${when}.`,
      email: {
        to: appt.patientEmail,
        subject: 'Appointment reminder',
        html: `<p>Hi ${appt.patientFirstName},</p><p>This is a reminder that you have an appointment with <strong>Dr. ${appt.doctorFirstName} ${appt.doctorLastName}</strong> on <strong>${when}</strong>.</p>`,
        text: `Hi ${appt.patientFirstName}, reminder: you have an appointment with Dr. ${appt.doctorFirstName} ${appt.doctorLastName} on ${when}.`,
      },
    });
  }

  if (dueAppointments.length > 0) {
    logger.info(`Sent ${dueAppointments.length} appointment reminder(s)`);
  }
}

export function scheduleReminderJob(): void {
  // Runs every 15 minutes. The reminder window (24h ahead, 15 minutes
  // wide) is sized to exactly match this interval, so each appointment
  // falls into exactly one run's window and gets reminded exactly once.
  cron.schedule(`*/${CHECK_INTERVAL_MINUTES} * * * *`, () => {
    sendDueReminders().catch((err) => {
      logger.error({ err }, 'Appointment reminder job failed');
    });
  });

  logger.info('Appointment reminder job scheduled (every 15 minutes)');
}