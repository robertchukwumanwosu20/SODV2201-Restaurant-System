import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { DateTime } from 'luxon';
import { timezone } from '../config.js';
import { User, Reservation, Order, publicUser } from '../models.js';
import { requireLogin, requireAdmin } from '../middleware/auth.js';
import { requireFields, objectId, text, email, phone, password, choice, HttpError } from '../validation.js';
const router = Router();
router.use(requireLogin);
router.get('/', requireAdmin, async (req, res) => res.json({ users: (await User.find({ active: true }).sort({ createdAt: -1 })).map(publicUser) }));
router.post('/', requireAdmin, async (req, res) => {
  requireFields(req.body, ['name', 'email', 'phone', 'password', 'role']);
  const values = { name: text(req.body.name, 'Name', 80), email: email(req.body.email), phone: phone(req.body.phone),
    role: choice(req.body.role, ['customer', 'admin'], 'Role'), passwordHash: await bcrypt.hash(password(req.body.password), 12) };
  const user = await User.create(values);
  res.status(201).json({ user: publicUser(user) });
});
router.param('id', (req, res, next, id) => { objectId(id); next(); });
async function targetUser(req) {
  if (req.user.role !== 'admin' && req.user.id !== req.params.id) throw new HttpError(404, 'User not found.');
  const user = await User.findOne({ _id: req.params.id, active: true });
  if (!user) throw new HttpError(404, 'User not found.');
  return user;
}
router.get('/:id', async (req, res) => res.json({ user: publicUser(await targetUser(req)) }));
router.patch('/:id', async (req, res) => {
  const user = await targetUser(req);
  // Roles are assigned at admin-only account creation, not through profile edits.
  requireFields(req.body, ['name', 'email', 'phone', 'password']);
  if (!Object.keys(req.body).length) throw new HttpError(400, 'Provide a field to update.');
  if (req.body.name !== undefined) user.name = text(req.body.name, 'Name', 80);
  if (req.body.email !== undefined) user.email = email(req.body.email);
  if (req.body.phone !== undefined) user.phone = phone(req.body.phone);
  if (req.body.password !== undefined) {
    if (user.id !== req.user.id) throw new HttpError(403, 'Users must change their own passwords.');
    user.passwordHash = await bcrypt.hash(password(req.body.password), 12);
    // All sessions using the previous version become invalid on their next request.
    user.sessionVersion += 1;
  }
  await user.save();
  res.json({ user: publicUser(user) });
});
router.delete('/:id', async (req, res) => {
  const user = await targetUser(req);
  if (user.role === 'admin' && user.id === req.user.id) throw new HttpError(409, 'Administrators cannot delete their own account.');
  const now = DateTime.now().setZone(timezone);
  const today = now.toISODate();
  const hasBookings = await Reservation.exists({ userId: user._id, active: true, $or: [
    { date: { $gt: today } }, { date: today, time: { $gt: now.toFormat('HH:mm') } }
  ] });
  const hasOrders = await Order.exists({ userId: user._id, status: { $nin: ['Delivered', 'Collected', 'Cancelled'] } });
  if (hasBookings || hasOrders) throw new HttpError(409, 'Cancel active reservations and finish or cancel open orders before deleting the account.');
  user.active = false; await user.save();
  if (user.id === req.user.id) {
    await new Promise((resolve, reject) => req.session.destroy(error => error ? reject(error) : resolve()));
    res.clearCookie('maple.sid');
  }
  res.json({ message: 'Account deleted. Historical orders and reservations are retained.' });
});
export default router;
