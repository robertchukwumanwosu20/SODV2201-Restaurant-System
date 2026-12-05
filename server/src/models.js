import mongoose from 'mongoose';
import { categories, dietaryOptions, reservationTypes } from './config.js';
const { Schema } = mongoose;
const options = { timestamps: true, optimisticConcurrency: true };

const userSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  phone: { type: String, default: '' },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['customer', 'admin'], default: 'customer' },
  active: { type: Boolean, default: true },
  sessionVersion: { type: Number, default: 0 }
}, options);

const menuSchema = new Schema({
  name: { type: String, required: true, maxlength: 80 },
  category: { type: String, required: true, enum: categories },
  description: { type: String, required: true, maxlength: 300 },
  ingredients: { type: String, required: true, maxlength: 500 },
  priceCents: { type: Number, required: true, min: 1, max: 100000 },
  dietary: [{ type: String, enum: dietaryOptions }],
  available: { type: Boolean, default: true }
}, options);

const orderItemSchema = new Schema({
  menuItemId: { type: Schema.Types.ObjectId, ref: 'MenuItem', required: true },
  name: { type: String, required: true },
  priceCents: { type: Number, required: true },
  quantity: { type: Number, required: true, min: 1, max: 99 }
}, { _id: false });
const orderSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  items: { type: [orderItemSchema], required: true },
  method: { type: String, enum: ['Pickup', 'Delivery'], required: true },
  address: { type: String, default: '' },
  phone: { type: String, required: true },
  status: { type: String, enum: ['Received', 'Preparing', 'Ready', 'Delivered', 'Collected', 'Cancelled'], default: 'Received' },
  subtotalCents: Number,
  taxCents: Number,
  deliveryCents: Number,
  totalCents: Number
}, options);

const reservationSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  tableId: { type: String, required: true },
  date: { type: String, required: true },
  time: { type: String, required: true },
  guests: { type: Number, required: true, min: 1, max: 20 },
  type: { type: String, enum: reservationTypes, required: true },
  requirements: { type: String, maxlength: 500, default: '' },
  status: { type: String, enum: ['Pending', 'Approved', 'Cancelled'], default: 'Pending' },
  active: { type: Boolean, default: true },
  slots: [Number]
}, options);
// Each active booking occupies four half-hour slots. The database rejects
// overlapping slots for the same table/date, including simultaneous requests.
reservationSchema.index({ tableId: 1, date: 1, slots: 1 }, {
  unique: true,
  partialFilterExpression: { active: true },
  name: 'unique_active_table_slots'
});

export const User = mongoose.model('User', userSchema);
export const MenuItem = mongoose.model('MenuItem', menuSchema);
export const Order = mongoose.model('Order', orderSchema);
export const Reservation = mongoose.model('Reservation', reservationSchema);
export async function initialiseModels() {
  await Promise.all([User.init(), MenuItem.init(), Order.init(), Reservation.init()]);
}
export function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email, phone: user.phone, role: user.role };
}
export function publicMenu(item) {
  return { id: item.id, name: item.name, category: item.category, description: item.description,
    ingredients: item.ingredients, price: item.priceCents / 100, dietary: item.dietary,
    available: item.available };
}
export function publicOrder(order) {
  return { id: order.id, userId: String(order.userId), method: order.method, address: order.address,
    phone: order.phone, status: order.status, createdAt: order.createdAt, updatedAt: order.updatedAt,
    items: order.items.map(item => ({ menuItemId: String(item.menuItemId), name: item.name,
      price: item.priceCents / 100, quantity: item.quantity })),
    subtotal: order.subtotalCents / 100, tax: order.taxCents / 100,
    delivery: order.deliveryCents / 100, total: order.totalCents / 100 };
}
export function publicReservation(item) {
  return { id: item.id, userId: String(item.userId), tableId: item.tableId, date: item.date,
    time: item.time, guests: item.guests, type: item.type, requirements: item.requirements,
    status: item.status, createdAt: item.createdAt, updatedAt: item.updatedAt };
}
