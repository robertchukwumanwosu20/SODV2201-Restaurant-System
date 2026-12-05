import { Router } from 'express';
import { Order, publicOrder } from '../models.js';
import { ownerFilter, requireLogin, requireAdmin } from '../middleware/auth.js';
import { priceItems, calculateTotals, deliveryDetails } from '../services/orders.js';
import { requireFields, objectId, integer, choice, HttpError } from '../validation.js';
const router = Router();
router.use(requireLogin);
router.get('/', async (req, res) => res.json({ orders: (await Order.find(ownerFilter(req)).sort({ createdAt: -1 })).map(publicOrder) }));
router.post('/', async (req, res) => {
  requireFields(req.body, ['items', 'method', 'phone', 'address']);
  const details = deliveryDetails(req.body);
  const items = await priceItems(req.body.items);
  const order = await Order.create({ userId: req.user._id, ...details, items, ...calculateTotals(items, details.method) });
  res.status(201).json({ order: publicOrder(order), message: 'Order confirmed.' });
});
router.param('id', (req, res, next, id) => { objectId(id); next(); });
async function findOrder(req) {
  const order = await Order.findOne({ _id: req.params.id, ...ownerFilter(req) });
  if (!order) throw new HttpError(404, 'Order not found.');
  return order;
}
function editable(order) {
  if (order.status !== 'Received') throw new HttpError(409, 'Only orders with Received status can be edited or cancelled by the customer.');
}
router.get('/:id', async (req, res) => res.json({ order: publicOrder(await findOrder(req)) }));
router.patch('/:id', async (req, res) => {
  requireFields(req.body, ['items', 'method', 'phone', 'address']);
  if (!Object.keys(req.body).length) throw new HttpError(400, 'Provide a field to update.');
  const order = await findOrder(req); editable(order);
  const details = deliveryDetails({ method: order.method, phone: order.phone, address: order.address, ...req.body });
  const items = await priceItems(req.body.items || order.items.map(item => ({ menuItemId: String(item.menuItemId), quantity: item.quantity })));
  Object.assign(order, details, { items }, calculateTotals(items, details.method)); await order.save();
  res.json({ order: publicOrder(order) });
});
router.post('/:id/items', async (req, res) => {
  requireFields(req.body, ['menuItemId', 'quantity']); objectId(req.body.menuItemId); req.body.menuItemId = req.body.menuItemId.toLowerCase(); integer(req.body.quantity, 1, 99, 'Quantity');
  const order = await findOrder(req); editable(order);
  const items = order.items.map(item => ({ menuItemId: String(item.menuItemId), quantity: item.quantity }));
  const existing = items.find(item => item.menuItemId === req.body.menuItemId);
  if (existing) existing.quantity = integer(existing.quantity + req.body.quantity, 1, 99, 'Combined quantity');
  else items.push(req.body);
  order.items = await priceItems(items); Object.assign(order, calculateTotals(order.items, order.method)); await order.save();
  res.json({ order: publicOrder(order) });
});
router.delete('/:id/items/:menuItemId', async (req, res) => {
  objectId(req.params.menuItemId);
  const order = await findOrder(req); editable(order);
  const items = order.items.filter(item => String(item.menuItemId) !== req.params.menuItemId.toLowerCase());
  if (items.length === order.items.length) throw new HttpError(404, 'Item not found in this order.');
  if (!items.length) throw new HttpError(409, 'Cancel the order instead of removing its last item.');
  order.items = items; Object.assign(order, calculateTotals(items, order.method)); await order.save();
  res.json({ order: publicOrder(order) });
});
router.patch('/:id/status', requireAdmin, async (req, res) => {
  requireFields(req.body, ['status']);
  const order = await findOrder(req);
  const allowed = ['Received', 'Preparing', 'Ready', order.method === 'Delivery' ? 'Delivered' : 'Collected', 'Cancelled'];
  const status = choice(req.body.status, allowed, 'Status');
  if (['Delivered', 'Collected', 'Cancelled'].includes(order.status)) throw new HttpError(409, 'Completed or cancelled orders cannot be changed.');
  order.status = status; await order.save(); res.json({ order: publicOrder(order) });
});
router.delete('/:id', async (req, res) => {
  const order = await findOrder(req);
  if (req.user.role !== 'admin') editable(order);
  if (['Delivered', 'Collected', 'Cancelled'].includes(order.status)) throw new HttpError(409, 'Order is already completed or cancelled.');
  order.status = 'Cancelled'; await order.save(); res.json({ order: publicOrder(order), message: 'Order cancelled.' });
});
export default router;
