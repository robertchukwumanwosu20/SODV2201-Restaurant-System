import { randomBytes, timingSafeEqual } from 'node:crypto';
import { User } from '../models.js';
import { HttpError } from '../validation.js';

export function csrfToken(req) {
  if (!req.session.csrfToken) req.session.csrfToken = randomBytes(32).toString('hex');
  return req.session.csrfToken;
}
export function csrfProtection(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const token = req.get('X-CSRF-Token');
  const expected = req.session.csrfToken;
  if (!token || !expected || Buffer.byteLength(token) !== Buffer.byteLength(expected) || !timingSafeEqual(Buffer.from(token), Buffer.from(expected))) return next(new HttpError(403, 'Missing or invalid CSRF token. Fetch /api/auth/csrf first.'));
  next();
}
export async function requireLogin(req, res, next) {
  if (!req.session.userId) throw new HttpError(401, 'Login required.');
  const user = await User.findOne({ _id: req.session.userId, active: true });
  if (!user || user.sessionVersion !== req.session.userVersion) throw new HttpError(401, 'Your account is no longer available.');
  req.user = user;
  next();
}
export function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') throw new HttpError(403, 'Administrator access required.');
  next();
}
export function ownerFilter(req) {
  return req.user.role === 'admin' ? {} : { userId: req.user._id };
}
export async function startSession(req, user) {
  await new Promise((resolve, reject) => req.session.regenerate(error => error ? reject(error) : resolve()));
  req.session.userId = user.id;
  req.session.userVersion = user.sessionVersion;
  const token = csrfToken(req);
  await new Promise((resolve, reject) => req.session.save(error => error ? reject(error) : resolve()));
  return token;
}
