import mongoose from 'mongoose';
import { DateTime } from 'luxon';
import { tables, categories, dietaryOptions, reservationTypes, timezone, closedDates } from './config.js';

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export function requireFields(body, allowed) {
  if (!body || Array.isArray(body) || typeof body !== 'object') throw new HttpError(400, 'Send a JSON object.');
  const extra = Object.keys(body).filter(key => !allowed.includes(key));
  if (extra.length) throw new HttpError(400, `Unknown or protected fields: ${extra.join(', ')}.`);
}
export function text(value, label, max = 100, required = true) {
  if (value === undefined && !required) return '';
  if (typeof value !== 'string' || (required && !value.trim()) || value.trim().length > max) {
    throw new HttpError(400, `${label} must be ${required ? 'nonempty text' : 'text'} of at most ${max} characters.`);
  }
  return value.trim();
}
export function choice(value, allowed, label) {
  if (!allowed.includes(value)) throw new HttpError(400, `${label} must be one of: ${allowed.join(', ')}.`);
  return value;
}
export function integer(value, min, max, label) {
  if (!Number.isInteger(value) || value < min || value > max) throw new HttpError(400, `${label} must be an integer from ${min} to ${max}.`);
  return value;
}
export function objectId(value) {
  if (typeof value !== 'string' || !mongoose.isObjectIdOrHexString(value)) throw new HttpError(400, 'Invalid record ID.');
  return value;
}
export function email(value) {
  const result = text(value, 'Email', 120).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result)) throw new HttpError(400, 'Enter a valid email address.');
  return result;
}
export function phone(value, required = false) {
  const result = text(value, 'Phone', 20, required);
  if (result && !/^[+\d() .-]{7,20}$/.test(result)) throw new HttpError(400, 'Enter a valid phone number (7–20 characters).');
  return result;
}
export function password(value) {
  if (typeof value !== 'string' || value.length < 10 || Buffer.byteLength(value) > 72) throw new HttpError(400, 'Password must contain at least 10 characters and at most 72 UTF-8 bytes.');
  return value;
}
export function menuInput(body) {
  requireFields(body, ['name', 'category', 'description', 'ingredients', 'price', 'dietary', 'available']);
  if (typeof body.price !== 'number' || !Number.isFinite(body.price) || body.price <= 0 || body.price > 1000 || Math.abs(body.price * 100 - Math.round(body.price * 100)) > 0.000001) throw new HttpError(400, 'Price must be a number from 0.01 to 1000 with at most two decimal places.');
  if (!Array.isArray(body.dietary) || body.dietary.some(value => !dietaryOptions.includes(value))) throw new HttpError(400, 'Dietary must be an array of supported dietary tags.');
  if (typeof body.available !== 'boolean') throw new HttpError(400, 'Available must be true or false.');
  return { name: text(body.name, 'Name', 80), category: choice(body.category, categories, 'Category'),
    description: text(body.description, 'Description', 300), ingredients: text(body.ingredients, 'Ingredients', 500),
    priceCents: Math.round(body.price * 100), dietary: [...new Set(body.dietary)], available: body.available };
}
export function reservationInput(body) {
  requireFields(body, ['tableId', 'date', 'time', 'guests', 'type', 'requirements']);
  const table = tables.find(item => item.id === body.tableId);
  if (!table) throw new HttpError(400, 'Select a valid table.');
  const guests = integer(body.guests, 1, table.capacity, 'Guests');
  if (typeof body.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.date) || typeof body.time !== 'string' || !/^(1[1-9]|20):(00|30)$/.test(body.time) || body.time > '20:00') throw new HttpError(400, 'Use a valid date and half-hour seating from 11:00 to 20:00.');
  const start = DateTime.fromISO(`${body.date}T${body.time}`, { zone: timezone });
  if (!start.isValid || start.toFormat('yyyy-MM-dd') !== body.date || start <= DateTime.now().setZone(timezone)) throw new HttpError(400, 'Reservation date and time must be valid and in the future.');
  if (closedDates.includes(body.date)) throw new HttpError(400, 'The restaurant is closed on that date.');
  const firstSlot = start.hour * 2 + start.minute / 30;
  return { tableId: table.id, date: body.date, time: body.time, guests,
    type: choice(body.type, reservationTypes, 'Reservation type'),
    requirements: text(body.requirements, 'Requirements', 500, false),
    slots: [firstSlot, firstSlot + 1, firstSlot + 2, firstSlot + 3] };
}
