import { MenuItem } from '../models.js';
import { requireFields, objectId, integer, choice, phone, text, HttpError } from '../validation.js';

export async function priceItems(items) {
  if (!Array.isArray(items) || items.length < 1 || items.length > 30) throw new HttpError(400, 'An order must contain 1–30 different menu items.');
  const ids = new Set();
  for (const item of items) {
    requireFields(item, ['menuItemId', 'quantity']); objectId(item.menuItemId);
    integer(item.quantity, 1, 99, 'Quantity');
    if (ids.has(item.menuItemId.toLowerCase())) throw new HttpError(400, 'Combine duplicate menu items into one quantity.');
    ids.add(item.menuItemId.toLowerCase());
  }
  const menu = await MenuItem.find({ _id: { $in: [...ids] }, available: true });
  if (menu.length !== items.length) throw new HttpError(400, 'One or more menu items are unavailable or no longer exist.');
  return items.map(item => {
    const dish = menu.find(record => record.id === item.menuItemId.toLowerCase());
    return { menuItemId: dish._id, name: dish.name, priceCents: dish.priceCents, quantity: item.quantity };
  });
}
export function calculateTotals(items, method) {
  const subtotalCents = items.reduce((sum, item) => sum + item.priceCents * item.quantity, 0);
  const taxCents = Math.round(subtotalCents * 0.05);
  const deliveryCents = method === 'Delivery' ? 499 : 0;
  return { subtotalCents, taxCents, deliveryCents, totalCents: subtotalCents + taxCents + deliveryCents };
}
export function deliveryDetails(body) {
  const method = choice(body.method, ['Pickup', 'Delivery'], 'Order method');
  return { method, phone: phone(body.phone, true), address: method === 'Delivery' ? text(body.address, 'Delivery address', 200) : '' };
}
