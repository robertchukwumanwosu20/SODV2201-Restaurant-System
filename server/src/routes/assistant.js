import { Router } from 'express';
import { requireLogin } from '../middleware/auth.js';
import { requireFields, text } from '../validation.js';
import { answerQuestion } from '../services/assistant.js';
const router = Router();
router.post('/', requireLogin, async (req, res) => {
  requireFields(req.body, ['question']);
  const question = text(req.body.question, 'Question', 300);
  res.json({ mode: 'local-simulation', reply: await answerQuestion(question, req.user.id) });
});
export default router;
