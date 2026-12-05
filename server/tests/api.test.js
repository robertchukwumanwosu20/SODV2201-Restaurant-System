import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { User, MenuItem, Order, Reservation, initialiseModels } from '../src/models.js';
import { seedMenu } from '../scripts/seedData.js';
import { calculateTotals } from '../src/services/orders.js';
import { DateTime } from 'luxon';

let database, app, server, customer, second, admin, customerId, adminId, secondId, dish, cake, orderId, bookingId;
const tokens = new Map();
const futureDate = DateTime.now().plus({ days: 10 }).toISODate();
async function getToken(agent) { const response = await agent.get('/api/auth/csrf'); assert.equal(response.status, 200); tokens.set(agent, response.body.csrfToken); }
async function send(agent, method, path, body) {
  const req = agent[method](path).set('X-CSRF-Token', tokens.get(agent));
  const response = await (body === undefined ? req : req.send(body));
  if (response.body.csrfToken) tokens.set(agent, response.body.csrfToken);
  return response;
}
const booking = (overrides = {}) => ({ tableId: 'T2', date: futureDate, time: '18:00', guests: 4, type: 'Table', requirements: '', ...overrides });

before(async () => {
  database = await MongoMemoryServer.create({ binary: { version: process.env.MONGOMS_VERSION || '7.0.24' }, instance: { args: ['--nounixsocket'] } });
  await mongoose.connect(database.getUri('maple_table_test'));
  await initialiseModels();
  await MenuItem.insertMany(seedMenu);
  const user = await User.create({ name: 'Test Admin', email: 'admin@example.com', role: 'admin', passwordHash: await bcrypt.hash('AdminTest123!', 12) });
  adminId = user.id;
  app = createApp({ secret: 'test-only-secret-with-at-least-thirty-two-characters', origin: 'http://localhost:3000', production: false, testMode: true });
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  customer = request.agent(server); second = request.agent(server); admin = request.agent(server);
  for (const agent of [customer, second, admin]) await getToken(agent);
  dish = await MenuItem.findOne({ name: 'Chicken Alfredo' }); cake = await MenuItem.findOne({ name: 'Chocolate Lava Cake' });
}, { timeout: 180000 });
after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  if (app) await app.locals.sessionStore.close();
  await mongoose.disconnect();
  if (database) await database.stop();
});

test('public health, menu filters and table configuration use MongoDB', async () => {
  assert.equal((await customer.get('/api/health')).body.database, 'connected');
  const result = await customer.get('/api/menu?dietary=Vegan&maxPrice=6');
  assert.equal(result.status, 200); assert.equal(result.body.menu.length, 2);
  assert.equal((await customer.get('/api/tables')).body.tables.length, 4);
  assert.equal((await customer.get('/api/menu?category=invalid')).status, 400);
});
test('unauthenticated requests and CSRF failures are rejected', async () => {
  assert.equal((await customer.get('/api/orders')).status, 401);
  assert.equal((await customer.post('/api/auth/register').send({})).status, 403);
  assert.equal((await customer.get('/api/menu/not-an-id')).status, 400);
});
test('register creates only customers and hides password hashes', async () => {
  const details = { name: 'Customer One', email: 'one@example.com', phone: '4035551234', password: 'Customer123!' };
  assert.equal((await send(customer, 'post', '/api/auth/register', { ...details, role: 'admin' })).status, 400);
  const result = await send(customer, 'post', '/api/auth/register', details);
  assert.equal(result.status, 201); customerId = result.body.user.id;
  assert.equal(result.body.user.role, 'customer'); assert.equal(result.body.user.passwordHash, undefined);
  assert.equal((await customer.get('/api/auth/me')).body.user.id, customerId);
  const record = await User.findById(customerId).select('+passwordHash');
  assert.ok(record.passwordHash.startsWith('$2')); assert.notEqual(record.passwordHash, details.password);
  const other = await send(second, 'post', '/api/auth/register', { ...details, name: 'Second Customer', email: 'two@example.com' });
  secondId = other.body.user.id;
  assert.equal((await send(second, 'post', '/api/auth/register', details)).status, 409);
});
test('login verifies credentials and customers cannot manage menu/users', async () => {
  assert.equal((await send(admin, 'post', '/api/auth/login', { email: 'admin@example.com', password: 'WrongPassword123' })).status, 401);
  assert.equal((await send(admin, 'post', '/api/auth/login', { email: 'admin@example.com', password: 'AdminTest123!' })).status, 200);
  assert.equal((await customer.get('/api/users')).status, 403);
  assert.equal((await send(customer, 'post', '/api/menu', {})).status, 403);
  assert.equal((await customer.get(`/api/users/${secondId}`)).status, 404);
  assert.equal((await send(customer, 'patch', `/api/users/${customerId}`, { role: 'admin' })).status, 400);
});
test('admin menu CRUD validates prices and availability', async () => {
  const item = { name: 'Test Soup', category: 'Starters', description: 'Fresh soup', ingredients: 'Carrot, water', price: 7.25, dietary: ['Vegan'], available: true };
  assert.equal((await send(admin, 'post', '/api/menu', { ...item, price: -1 })).status, 400);
  const created = await send(admin, 'post', '/api/menu', item); assert.equal(created.status, 201);
  const id = created.body.item.id;
  assert.equal((await send(admin, 'put', `/api/menu/${id}`, { ...item, price: 8.25 })).body.item.price, 8.25);
  assert.equal((await send(admin, 'patch', `/api/menu/${id}/availability`, { available: false })).body.item.available, false);
  assert.equal((await send(admin, 'delete', `/api/menu/${id}`)).status, 200);
  assert.equal((await customer.get(`/api/menu/${id}`)).status, 404);
});
test('orders use server prices and integer-cent totals', async () => {
  const details = { method: 'Delivery', phone: '4035551234', address: '123 Test Street', items: [{ menuItemId: dish.id, quantity: 2 }] };
  assert.equal((await send(customer, 'post', '/api/orders', { ...details, total: 0.01 })).status, 400);
  assert.equal((await send(customer, 'post', '/api/orders', { ...details, items: [{ menuItemId: dish.id, quantity: 0 }] })).status, 400);
  const result = await send(customer, 'post', '/api/orders', details);
  assert.equal(result.status, 201); orderId = result.body.order.id;
  assert.equal(result.body.order.total, 44.87);
  assert.equal((await Order.findById(orderId)).totalCents, 4487);
  assert.deepEqual(calculateTotals([{ priceCents: 1899, quantity: 2 }], 'Delivery'), { subtotalCents: 3798, taxCents: 190, deliveryCents: 499, totalCents: 4487 });
});
test('order owners can add, remove and change quantities; others cannot read or edit', async () => {
  assert.equal((await second.get(`/api/orders/${orderId}`)).status, 404);
  assert.equal((await send(second, 'delete', `/api/orders/${orderId}`)).status, 404);
  assert.equal((await send(customer, 'post', `/api/orders/${orderId}/items`, { menuItemId: cake.id, quantity: 1 })).body.order.items.length, 2);
  const updated = await send(customer, 'patch', `/api/orders/${orderId}`, { items: [{ menuItemId: dish.id, quantity: 1 }, { menuItemId: cake.id, quantity: 2 }] });
  assert.equal(updated.status, 200); assert.equal(updated.body.order.items[1].quantity, 2);
  assert.equal((await send(customer, 'delete', `/api/orders/${orderId}/items/${cake.id}`)).body.order.items.length, 1);
  assert.equal((await send(customer, 'delete', `/api/orders/${orderId}/items/${dish.id}`)).status, 409);
});
test('admin updates status; unavailable items and edits after preparation are blocked', async () => {
  assert.equal((await send(customer, 'patch', `/api/orders/${orderId}/status`, { status: 'Preparing' })).status, 403);
  assert.equal((await send(admin, 'patch', `/api/orders/${orderId}/status`, { status: 'Preparing' })).status, 200);
  assert.equal((await send(customer, 'patch', `/api/orders/${orderId}`, { method: 'Pickup' })).status, 409);
  await send(admin, 'patch', `/api/menu/${cake.id}/availability`, { available: false });
  assert.equal((await send(customer, 'post', '/api/orders', { method: 'Pickup', phone: '4035551234', items: [{ menuItemId: cake.id, quantity: 1 }] })).status, 400);
  await send(admin, 'patch', `/api/menu/${cake.id}/availability`, { available: true });
});
test('reservations validate dates, hours, capacity and ownership', async () => {
  assert.equal((await send(customer, 'post', '/api/reservations', booking({ date: '2020-01-01' }))).status, 400);
  assert.equal((await send(customer, 'post', '/api/reservations', booking({ time: '23:00' }))).status, 400);
  assert.equal((await send(customer, 'post', '/api/reservations', booking({ guests: 5 }))).status, 400);
  const result = await send(customer, 'post', '/api/reservations', booking()); assert.equal(result.status, 201); bookingId = result.body.reservation.id;
  assert.equal((await second.get(`/api/reservations/${bookingId}`)).status, 404);
  assert.equal((await send(second, 'put', `/api/reservations/${bookingId}`, booking())).status, 404);
});
test('database index prevents overlapping and concurrent table bookings', async () => {
  assert.equal((await send(second, 'post', '/api/reservations', booking({ time: '18:30' }))).status, 409);
  const [a, b] = await Promise.all([
    send(customer, 'post', '/api/reservations', booking({ tableId: 'T3', guests: 4 })),
    send(second, 'post', '/api/reservations', booking({ tableId: 'T3', guests: 4 }))
  ]);
  assert.deepEqual([a.status, b.status].sort(), [201, 409]);
  const response = await customer.get(`/api/tables/availability?date=${futureDate}&time=18:00`);
  assert.equal(response.body.tables.find(table => table.id === 'T2').available, false);
});
test('updates recheck conflicts, approval is admin-only, cancellation frees slots', async () => {
  assert.equal((await send(customer, 'put', `/api/reservations/${bookingId}`, booking({ time: '17:30' }))).status, 200);
  assert.equal((await send(customer, 'patch', `/api/reservations/${bookingId}/status`, { status: 'Approved' })).status, 403);
  assert.equal((await send(admin, 'patch', `/api/reservations/${bookingId}/status`, { status: 'Approved' })).body.reservation.status, 'Approved');
  assert.equal((await send(customer, 'delete', `/api/reservations/${bookingId}`)).status, 200);
  assert.equal((await send(second, 'post', '/api/reservations', booking())).status, 201);
  assert.equal((await send(admin, 'patch', `/api/reservations/${bookingId}/status`, { status: 'Approved' })).status, 409);
});
test('event endpoints store requirements, update and cancel bookings', async () => {
  assert.equal((await send(customer, 'post', '/api/events', booking())).status, 400);
  const details = booking({ tableId: 'E1', guests: 15, type: 'Birthday party', requirements: 'Vegetarian menu' });
  const created = await send(customer, 'post', '/api/events', details); assert.equal(created.status, 201);
  const id = created.body.reservation.id;
  assert.equal((await customer.get(`/api/events/${id}`)).body.reservation.requirements, 'Vegetarian menu');
  assert.equal((await send(customer, 'put', `/api/events/${id}`, { ...details, guests: 16 })).body.reservation.guests, 16);
  assert.equal((await send(admin, 'patch', `/api/events/${id}/status`, { status: 'Approved' })).status, 200);
  assert.equal((await send(customer, 'delete', `/api/events/${id}`)).body.reservation.status, 'Cancelled');
});
test('assistant uses current menu and only the logged-in customer history', async () => {
  const own = await send(customer, 'post', '/api/assistant', { question: 'What did I order last time?' });
  assert.equal(own.body.mode, 'local-simulation'); assert.match(own.body.reply, /Chicken Alfredo/);
  assert.match((await send(second, 'post', '/api/assistant', { question: 'last order' })).body.reply, /not placed/);
  assert.match((await send(customer, 'post', '/api/assistant', { question: 'vegan' })).body.reply, /Garden Salad/);
});
test('admin user CRUD, session persistence, password invalidation and account deletion', async () => {
  const created = await send(admin, 'post', '/api/users', { name: 'Temporary', email: 'temporary@example.com', phone: '', password: 'Temporary123!', role: 'customer' });
  assert.equal(created.status, 201); const id = created.body.user.id;
  assert.equal((await send(admin, 'patch', `/api/users/${id}`, { name: 'Updated Name' })).body.user.name, 'Updated Name');
  assert.equal((await admin.get('/api/users')).status, 200);
  assert.equal((await send(admin, 'delete', `/api/users/${id}`)).status, 200);
  assert.equal((await admin.get(`/api/users/${id}`)).status, 404);
  const anotherSession = request.agent(server); await getToken(anotherSession);
  assert.equal((await send(anotherSession, 'post', '/api/auth/login', { email: 'two@example.com', password: 'Customer123!' })).status, 200);
  assert.equal((await send(second, 'patch', `/api/users/${secondId}`, { password: 'ChangedPassword123!' })).status, 200);
  assert.equal((await anotherSession.get('/api/auth/me')).status, 401);
  assert.equal((await customer.get('/api/auth/me')).status, 200);
});
test('cancelled orders stay as history and menu deletion preserves snapshots', async () => {
  const temp = await send(admin, 'post', '/api/menu', { name: 'Snapshot Dish', category: 'Mains', description: 'Test meal', ingredients: 'Rice', price: 10, dietary: [], available: true });
  const id = temp.body.item.id;
  const result = await send(admin, 'post', '/api/orders', { method: 'Pickup', phone: '4035551234', items: [{ menuItemId: id.toUpperCase(), quantity: 1 }] });
  assert.equal(result.status, 201); const order = result.body.order.id;
  await send(admin, 'delete', `/api/menu/${id}`);
  assert.equal((await admin.get(`/api/orders/${order}`)).body.order.items[0].name, 'Snapshot Dish');
  assert.equal((await send(admin, 'delete', `/api/orders/${order}`)).body.order.status, 'Cancelled');
  assert.equal((await send(admin, 'patch', `/api/orders/${order}/status`, { status: 'Preparing' })).status, 409);
});
test('rescheduling into an occupied table fails without losing the original booking', async () => {
  const nextDay = DateTime.now().plus({ days: 12 }).toISODate();
  const a = await send(admin, 'post', '/api/reservations', booking({ date: nextDay, tableId: 'T2', time: '16:00' }));
  const b = await send(admin, 'post', '/api/reservations', booking({ date: nextDay, tableId: 'T2', time: '18:00' }));
  assert.equal(a.status, 201); assert.equal(b.status, 201);
  assert.equal((await send(admin, 'put', `/api/reservations/${a.body.reservation.id}`, booking({ date: nextDay, tableId: 'T2', time: '17:30' }))).status, 409);
  assert.equal((await admin.get(`/api/reservations/${a.body.reservation.id}`)).body.reservation.time, '16:00');
});
test('deleted users cannot reuse an existing authenticated session', async () => {
  const agent = request.agent(server); await getToken(agent);
  const created = await send(agent, 'post', '/api/auth/register', { name: 'Delete Me', email: 'delete@example.com', password: 'DeleteAccount123!' });
  assert.equal(created.status, 201);
  assert.equal((await send(admin, 'delete', `/api/users/${created.body.user.id}`)).status, 200);
  assert.equal((await agent.get('/api/auth/me')).status, 401);
  assert.equal((await send(agent, 'post', '/api/auth/login', { email: 'delete@example.com', password: 'DeleteAccount123!' })).status, 401);
});
test('malformed JSON, foreign origins, protected fields and logout are handled', async () => {
  const broken = await customer.post('/api/orders').set('Content-Type', 'application/json').set('X-CSRF-Token', tokens.get(customer)).send('{');
  assert.equal(broken.status, 400);
  assert.equal((await customer.get('/api/menu').set('Origin', 'https://example.org')).status, 403);
  assert.equal((await send(customer, 'post', '/api/auth/logout')).status, 200);
  assert.equal((await customer.get('/api/auth/me')).status, 401);
});
