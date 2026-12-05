import 'dotenv/config';

export const tables = [
  { id: 'T1', name: 'Window table', capacity: 2 },
  { id: 'T2', name: 'Main dining table', capacity: 4 },
  { id: 'T3', name: 'Family table', capacity: 6 },
  { id: 'E1', name: 'Event room', capacity: 20 }
];
export const categories = ['Starters', 'Mains', 'Desserts', 'Beverages'];
export const dietaryOptions = ['Vegetarian', 'Vegan', 'Gluten-free'];
export const reservationTypes = ['Table', 'Birthday party', 'Corporate gathering'];
export const timezone = process.env.RESTAURANT_TIMEZONE || 'America/Edmonton';
export const closedDates = (process.env.CLOSED_DATES || '').split(',').map(value => value.trim()).filter(Boolean);

export function readConfig() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32 || secret.startsWith('replace-with')) {
    throw new Error('Set SESSION_SECRET in .env to a random value of at least 32 characters.');
  }
  if (!process.env.MONGODB_URI) throw new Error('Set MONGODB_URI in .env.');
  const origin = process.env.APP_ORIGIN || 'http://localhost:3000';
  if (!/^https?:\/\//.test(origin)) throw new Error('APP_ORIGIN must be an http(s) origin.');
  return {
    mongoUri: process.env.MONGODB_URI,
    secret,
    origin: new URL(origin).origin,
    port: Number(process.env.PORT) || 3000,
    production: process.env.NODE_ENV === 'production'
  };
}
