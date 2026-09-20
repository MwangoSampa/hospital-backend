import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { listAuditLogsQuerySchema } from './auditLogs.schema';
import * as auditLogsController from './auditLogs.controller';

const router = Router();

// Audit trail is admin-only - it's the record of who looked at or
// changed what, which is itself sensitive.
router.use(authenticate, authorize('ADMIN'));

router.get('/', validate({ query: listAuditLogsQuerySchema }), auditLogsController.listAuditLogs);

export default router;
