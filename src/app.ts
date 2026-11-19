import path from 'path';
import express, { type Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { env } from './config/env';
import { requestLogger } from './middleware/requestLogger';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import authRoutes from './modules/auth/auth.routes';
import usersRoutes from './modules/users/users.routes';
import patientsRoutes from './modules/patients/patients.routes';
import doctorsRoutes from './modules/doctors/doctors.routes';
import appointmentsRoutes from './modules/appointments/appointments.routes';
import notificationsRoutes from './modules/notifications/notifications.routes';
import billingRoutes from './modules/billing/billing.routes';
import pharmacyRoutes from './modules/pharmacy/pharmacy.routes';
import laboratoryRoutes from './modules/laboratory/laboratory.routes';
import reportsRoutes from './modules/reports/reports.routes';
import auditLogsRoutes from './modules/auditLogs/auditLogs.routes';
import triageRoutes from './modules/triage/triage.routes';
import paymentGatewayRoutes from './modules/paymentGateway/paymentGateway.routes';
import queueRoutes from './modules/queue/queue.routes';
import clinicalRecordsRoutes, { timelineRouter } from './modules/clinicalRecords/clinicalRecords.routes';
import analyticsRoutes from './modules/analytics/analytics.routes';
import verifyRoutes from './modules/verify/verify.routes';
import simulatorRoutes from './modules/simulator/simulator.routes';

export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(
    cors({
      origin: env.CLIENT_URL,
      credentials: true,
    }),
  );
  app.use(compression());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());
  app.use(requestLogger);

  // Applies to every route below - generous enough for normal use, tight
  // enough to blunt brute-force/credential-stuffing attempts.
  app.use(
    rateLimit({
      windowMs: env.RATE_LIMIT_WINDOW_MS,
      limit: env.RATE_LIMIT_MAX_REQUESTS,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: { message: 'Too many requests. Please wait a few minutes and try again.', code: 'TOO_MANY_REQUESTS' } },
    }),
  );

  // Much tighter limit on signing in, to slow down password guessing.
  app.use(
    '/api/v1/auth/login',
    rateLimit({
      windowMs: env.RATE_LIMIT_WINDOW_MS,
      limit: 20,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: { message: 'Too many login attempts. Please wait a few minutes and try again.', code: 'TOO_MANY_REQUESTS' } },
    }),
  );

  app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  const apiV1 = express.Router();
  apiV1.use('/auth', authRoutes);
  apiV1.use('/users', usersRoutes);
  apiV1.use('/patients', timelineRouter); // /patients/me/timeline, /patients/:id/timeline
  apiV1.use('/patients', patientsRoutes);
  apiV1.use('/doctors', doctorsRoutes);
  apiV1.use('/appointments', appointmentsRoutes);
  apiV1.use('/notifications', notificationsRoutes);
  apiV1.use('/billing', billingRoutes);
  apiV1.use('/pharmacy', pharmacyRoutes);
  apiV1.use('/laboratory', laboratoryRoutes);
  apiV1.use('/reports', reportsRoutes);
  apiV1.use('/audit-logs', auditLogsRoutes);
  apiV1.use('/triage', triageRoutes);
  apiV1.use('/payment-gateway', paymentGatewayRoutes);
  apiV1.use('/queue', queueRoutes);
  apiV1.use('/medical-records', clinicalRecordsRoutes);
  apiV1.use('/analytics', analyticsRoutes);

  app.use('/api/v1', apiV1);

  // Public pages opened by scanning a health card or receipt QR code.
  // Public images used in patient emails (e.g. /public/email/hospital-logo.png).
  // Email apps load these from another site, so allow cross-origin use.
  app.use(
    '/public',
    express.static(path.join(process.cwd(), 'public'), {
      maxAge: '30d',
      setHeaders: (res) => res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin'),
    }),
  );

  app.use(verifyRoutes);
  app.use(simulatorRoutes); // Smart Pay phone simulator page (/simulator)

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
