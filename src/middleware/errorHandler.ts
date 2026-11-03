import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../utils/AppError';
import { logger } from '../config/logger';

// ─── Validation error message ─────────────────────────────────────────────────

/**
 * Turns the first problem in a ZodError into one sentence the app can show
 * as-is, e.g. "Heart rate bpm: Too small: expected number to be >=20" or a
 * schema's own message such as "Systolic pressure must be higher than
 * diastolic pressure (e.g. 120/80)". The full per-field list still goes in
 * `details`.
 */
function describeValidationError(err: ZodError): string {
  const issue = err.issues[0];
  if (!issue) return 'Validation failed';
  if (issue.code === 'custom' || issue.path.length === 0) return issue.message;
  const field = String(issue.path[issue.path.length - 1])
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase();
  return `${field.charAt(0).toUpperCase()}${field.slice(1)}: ${issue.message}`;
}

// ─── MySQL / Drizzle error detection helpers ──────────────────────────────────

/**
 * Extracts the underlying MySQL error code and message from any error shape
 * that Drizzle or mysql2 might throw. Returns null if it isn't a DB error.
 */
function extractMysqlError(err: unknown): { code: string; message: string } | null {
  if (!err || typeof err !== 'object') return null;

  // DrizzleQueryError wraps the original driver error in `cause`
  const cause = (err as { cause?: unknown }).cause ?? err;

  const code =
    (cause as { code?: unknown }).code ??
    (cause as { errno?: unknown }).errno ??
    (err as { code?: unknown }).code;

  const message =
    (cause as { sqlMessage?: unknown }).sqlMessage ??
    (cause as { message?: unknown }).message ??
    (err as { message?: unknown }).message;

  if (typeof code !== 'string' && typeof code !== 'number') return null;
  return { code: String(code), message: String(message ?? '') };
}

/**
 * Maps a MySQL error code to a plain-English message safe to send to the
 * client. Returns null for codes we don't recognise (fallthrough to generic).
 */
function mysqlCodeToUserMessage(code: string): { status: number; message: string; errorCode: string } | null {
  switch (code) {
    // ER_NO_SUCH_TABLE  – table doesn't exist (pending migration)
    case 'ER_NO_SUCH_TABLE':
    case '1146':
      return {
        status: 503,
        message: 'This feature is temporarily unavailable. Please contact support if the problem persists.',
        errorCode: 'FEATURE_UNAVAILABLE',
      };

    // ER_BAD_FIELD_ERROR – column doesn't exist (schema drift / pending migration)
    case 'ER_BAD_FIELD_ERROR':
    case '1054':
      return {
        status: 503,
        message: 'The data structure for this feature is out of date. Please contact support.',
        errorCode: 'SCHEMA_OUTDATED',
      };

    // ER_DUP_ENTRY – unique constraint violation
    case 'ER_DUP_ENTRY':
    case '1062':
      return {
        status: 409,
        message: 'A record with these details already exists.',
        errorCode: 'DUPLICATE_ENTRY',
      };

    // ER_DATA_TOO_LONG – field exceeds column length
    case 'ER_DATA_TOO_LONG':
    case '1406':
      return {
        status: 400,
        message: 'One or more values are too long. Please shorten your input and try again.',
        errorCode: 'DATA_TOO_LONG',
      };

    // ER_NO_REFERENCED_ROW_2 – FK constraint: referenced row doesn't exist
    case 'ER_NO_REFERENCED_ROW_2':
    case '1452':
      return {
        status: 400,
        message: 'The referenced record does not exist.',
        errorCode: 'REFERENCE_NOT_FOUND',
      };

    // ER_ROW_IS_REFERENCED_2 – FK constraint: row is still referenced elsewhere
    case 'ER_ROW_IS_REFERENCED_2':
    case '1451':
      return {
        status: 409,
        message: 'This record cannot be deleted because it is still referenced by other data.',
        errorCode: 'RECORD_IN_USE',
      };

    // ER_LOCK_DEADLOCK / ER_LOCK_WAIT_TIMEOUT
    case 'ER_LOCK_DEADLOCK':
    case '1213':
    case 'ER_LOCK_WAIT_TIMEOUT':
    case '1205':
      return {
        status: 503,
        message: 'The database is busy. Please try again in a moment.',
        errorCode: 'DATABASE_BUSY',
      };

    default:
      return null;
  }
}

// ─── Handlers ────────────────────────────────────────────────────────────────

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    error: {
      message: `Route not found: ${req.method} ${req.originalUrl}`,
      code: 'ROUTE_NOT_FOUND',
    },
  });
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  // ── 1. Known operational AppErrors (NotFoundError, BadRequestError, etc.) ──
  if (err instanceof AppError) {
    if (!err.isOperational) {
      logger.error({ err }, 'Non-operational AppError');
    }
    res.status(err.statusCode).json({
      error: { message: err.message, code: err.code },
    });
    return;
  }

  // ── 2. Zod validation errors ───────────────────────────────────────────────
  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        message: describeValidationError(err),
        code: 'VALIDATION_ERROR',
        details: err.flatten().fieldErrors,
      },
    });
    return;
  }

  // ── 3. MySQL / Drizzle database errors ────────────────────────────────────
  const dbErr = extractMysqlError(err);
  if (dbErr) {
    const mapped = mysqlCodeToUserMessage(dbErr.code);
    // Always log the raw DB message + failing URL server-side so the team can
    // diagnose quickly — but never expose it to the API consumer.
    logger.error(
      { err, mysqlCode: dbErr.code, mysqlMessage: dbErr.message, url: req.originalUrl },
      'Database error',
    );
    if (mapped) {
      res.status(mapped.status).json({
        error: { message: mapped.message, code: mapped.errorCode },
      });
      return;
    }
    // Unmapped DB error — fall through to the generic 500 below
  }

  // ── 4. Catch-all ──────────────────────────────────────────────────────────
  logger.error({ err }, 'Unhandled error');
  res.status(500).json({
    error: {
      message: 'Something went wrong on our end. Please try again later.',
      code: 'INTERNAL_SERVER_ERROR',
    },
  });
}