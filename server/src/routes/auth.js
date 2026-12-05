import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { User, publicUser } from '../models.js';
import { requireFields, text, email, phone, password, HttpError } from '../validation.js';
import { csrfToken, requireLogin, startSession } from '../middleware/auth.js';

export default function authRoutes({ production, testMode = false }) {
  const router = Router();
  const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: testMode ? 1000 : 30, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many login/register attempts. Try again later.' } });
  router.get('/csrf', (req, res) => res.json({ csrfToken: csrfToken(req) }));
  router.post('/register', limiter, async (req, res) => {
    requireFields(req.body, ['name', 'email', 'phone', 'password']);
    const values = { name: text(req.body.name, 'Name', 80), email: email(req.body.email), phone: phone(req.body.phone), role: 'customer' };
    const hash = await bcrypt.hash(password(req.body.password), 12);
    const user = await User.create({ ...values, passwordHash: hash });
    const token = await startSession(req, user);
    res.status(201).json({ user: publicUser(user), csrfToken: token });
  });
  router.post('/login', limiter, async (req, res) => {
    requireFields(req.body, ['email', 'password']);
    const address = email(req.body.email);
    const candidate = password(req.body.password);
    const user = await User.findOne({ email: address, active: true }).select('+passwordHash');
    // A dummy comparison also runs for an unknown email.
    const hash = user?.passwordHash || '$2b$12$IaT1.JB4rDpVPM9y2oQfbuXy7w62Y58bDNujL2HQKw.vDP03kJ1xS';
    const matches = await bcrypt.compare(candidate, hash);
    if (!user || !matches) throw new HttpError(401, 'Email or password is incorrect.');
    const token = await startSession(req, user);
    res.json({ user: publicUser(user), csrfToken: token });
  });
  router.get('/me', requireLogin, (req, res) => res.json({ user: publicUser(req.user) }));
  router.post('/logout', async (req, res) => {
    await new Promise((resolve, reject) => req.session.destroy(error => error ? reject(error) : resolve()));
    res.clearCookie('maple.sid', { path: '/', httpOnly: true, sameSite: 'lax', secure: production });
    res.json({ message: 'Logged out.' });
  });
  return router;
}
