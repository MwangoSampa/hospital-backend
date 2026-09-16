import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { listUsersQuerySchema, updateUserSchema } from './users.schema';
import * as usersController from './users.controller';

const router = Router();

router.use(authenticate);

router.get('/', authorize('ADMIN'), validate({ query: listUsersQuerySchema }), usersController.listUsers);
router.get('/:id', usersController.getUser);
router.patch('/:id', validate({ body: updateUserSchema }), usersController.updateUser);

export default router;