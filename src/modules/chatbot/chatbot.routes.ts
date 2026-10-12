import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { sendChatMessageSchema } from './chatbot.schema';
import * as chatbotController from './chatbot.controller';

const router = Router();

// Patient-only - this is a patient-facing assistant. Staff have their own
// ways of getting answers (each other, documentation), and letting every
// role hit an LLM-backed endpoint would multiply API cost for no benefit.
router.use(authenticate, authorize('PATIENT'));

router.post('/message', validate({ body: sendChatMessageSchema }), chatbotController.sendMessage);

export default router;
