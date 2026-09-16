import type { Request } from 'express';
import { BadRequestError } from './AppError';

export function idParam(req: Request, paramName = 'id'): string {
  const value = req.params[paramName];
  if (!value || Array.isArray(value)) {
    throw new BadRequestError(`Missing required URL parameter: ${paramName}`);
  }
  return value;
}