import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DateTime } from 'luxon';
import { reservationInput, menuInput, password } from '../src/validation.js';
import { closedDates } from '../src/config.js';
import { calculateTotals } from '../src/services/orders.js';
const date = DateTime.now().plus({ days: 25 }).toISODate();
const details = { date, time: '18:00', tableId: 'T2', guests: 3, type: 'Table' };

test('half-hour slots encode an exact two-hour reservation', () => {
  assert.deepEqual(reservationInput(details).slots, [36, 37, 38, 39]);
  assert.deepEqual(reservationInput({ ...details, time: '20:00' }).slots, [40, 41, 42, 43]);
  assert.throws(() => reservationInput({ ...details, time: '20:30' }), /seating/);
  assert.throws(() => reservationInput({ ...details, time: '18:15' }), /seating/);
});
test('closed days and invalid calendar dates are rejected', () => {
  closedDates.push(date);
  try { assert.throws(() => reservationInput(details), /closed/); }
  finally { closedDates.pop(); }
  assert.throws(() => reservationInput({ ...details, date: '2028-02-30' }), /valid/);
});
test('menu price precision and dietary tags are checked', () => {
  const item = { name: 'Soup', category: 'Starters', description: 'Hot soup', ingredients: 'Carrot', price: 2.35, dietary: ['Vegan'], available: true };
  assert.equal(menuInput(item).priceCents, 235);
  assert.throws(() => menuInput({ ...item, price: 2.351 }), /decimal/);
  assert.throws(() => menuInput({ ...item, dietary: ['unknown'] }), /Dietary/);
  assert.throws(() => menuInput({ ...item, available: 'true' }), /Available/);
});
test('password validation prevents bcrypt truncation', () => {
  assert.throws(() => password('short'), /10 characters/);
  assert.throws(() => password('😀'.repeat(20)), /72 UTF-8 bytes/);
});
test('GST rounds to a cent and pickup has no delivery fee', () => {
  assert.deepEqual(calculateTotals([{ priceCents: 899, quantity: 1 }], 'Pickup'), { subtotalCents: 899, taxCents: 45, deliveryCents: 0, totalCents: 944 });
});
