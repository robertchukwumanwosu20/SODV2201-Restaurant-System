import { Router } from 'express';
import { DateTime } from 'luxon';
import { Reservation, publicReservation } from '../models.js';
import { requireLogin, requireAdmin, ownerFilter } from '../middleware/auth.js';
import { requireFields, reservationInput, objectId, choice, HttpError } from '../validation.js';
import { tables, timezone, closedDates } from '../config.js';

export const tableRoutes = Router();
tableRoutes.get('/', (req, res) => res.json({ tables, timezone, opens: '11:00', closes: '22:00', lastSeating: '20:00', durationMinutes: 120, closedDates }));
tableRoutes.get('/availability', async (req, res) => {
  const sample = reservationInput({ tableId: 'E1', date: req.query.date, time: req.query.time, guests: 1, type: 'Table' });
  const busy = await Reservation.find({ active: true, date: sample.date, slots: { $in: sample.slots } }).select('tableId');
  res.json({ date: sample.date, time: sample.time, tables: tables.map(table => ({ ...table, available: !busy.some(item => item.tableId === table.id) })) });
});

export default function reservationRoutes(eventsOnly = false) {
  const router = Router();
  router.use(requireLogin);
  const scope = req => ({ ...ownerFilter(req), ...(eventsOnly ? { type: { $ne: 'Table' } } : {}) });
  function input(body) {
    const data = reservationInput(body);
    if (eventsOnly && data.type === 'Table') throw new HttpError(400, 'Events must be Birthday party or Corporate gathering.');
    return data;
  }
  router.get('/', async (req, res) => res.json({ reservations: (await Reservation.find(scope(req)).sort({ date: 1, time: 1 })).map(publicReservation) }));
  router.post('/', async (req, res) => {
    const data = input(req.body);
    const booking = await Reservation.create({ ...data, userId: req.user._id });
    res.status(201).json({ reservation: publicReservation(booking), message: 'Reservation received. Administrator approval is pending.' });
  });
  router.param('id', (req, res, next, id) => { objectId(id); next(); });
  async function findBooking(req) {
    const booking = await Reservation.findOne({ _id: req.params.id, ...scope(req) });
    if (!booking) throw new HttpError(404, 'Reservation not found.');
    return booking;
  }
  function future(booking) {
    if (DateTime.fromISO(`${booking.date}T${booking.time}`, { zone: timezone }) <= DateTime.now().setZone(timezone)) throw new HttpError(409, 'Past reservations cannot be changed.');
    if (booking.status === 'Cancelled') throw new HttpError(409, 'Cancelled reservations cannot be changed.');
  }
  router.get('/:id', async (req, res) => res.json({ reservation: publicReservation(await findBooking(req)) }));
  router.put('/:id', async (req, res) => {
    const booking = await findBooking(req); future(booking);
    Object.assign(booking, input(req.body), { status: 'Pending' });
    await booking.save(); res.json({ reservation: publicReservation(booking), message: 'Updated reservation is pending approval.' });
  });
  router.patch('/:id/status', requireAdmin, async (req, res) => {
    requireFields(req.body, ['status']);
    const status = choice(req.body.status, ['Approved', 'Cancelled'], 'Status');
    const booking = await findBooking(req); future(booking);
    if (status === 'Approved' && closedDates.includes(booking.date)) throw new HttpError(409, 'The restaurant is closed on this date.');
    booking.status = status; booking.active = status !== 'Cancelled'; await booking.save();
    res.json({ reservation: publicReservation(booking) });
  });
  router.delete('/:id', async (req, res) => {
    const booking = await findBooking(req); future(booking);
    booking.status = 'Cancelled'; booking.active = false; await booking.save();
    res.json({ reservation: publicReservation(booking), message: 'Reservation cancelled.' });
  });
  return router;
}
