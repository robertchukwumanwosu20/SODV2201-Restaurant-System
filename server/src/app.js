import express from 'express';
import session from 'express-session';
import MongoStore from 'connect-mongo';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { fileURLToPath } from 'node:url';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import menuRoutes from './routes/menu.js';
import orderRoutes from './routes/orders.js';
import reservationRoutes, { tableRoutes } from './routes/reservations.js';
import assistantRoutes from './routes/assistant.js';
import { csrfProtection } from './middleware/auth.js';
import { errorHandler } from './middleware/errors.js';
import { HttpError } from './validation.js';

export function createApp(config) {
  const app = express();
  app.disable('x-powered-by');
  if (config.production) app.set('trust proxy', 1);
  app.use(helmet({ contentSecurityPolicy: { directives: { 'upgrade-insecure-requests': config.production ? [] : null } } }));
  app.use(express.json({ limit: '32kb' }));
  app.get('/api/health', (req, res) => {
    const connected = mongoose.connection.readyState === 1;
    res.status(connected ? 200 : 503).json({ service: 'Maple Table API', database: connected ? 'connected' : 'disconnected' });
  });
  const store = MongoStore.create({ client: mongoose.connection.getClient(), stringify: false, ttl: 60 * 60 * 8 });
  app.locals.sessionStore = store;
  store.on('error', error => console.error('Session store error:', error.name));
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const origin = req.get('Origin');
    if (origin && origin !== config.origin) return next(new HttpError(403, 'Cross-origin requests are not allowed.'));
    next();
  });
  app.use('/api', session({
    name: 'maple.sid', secret: config.secret, store,
    resave: false, saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', secure: config.production, maxAge: 8 * 60 * 60 * 1000 }
  }));
  app.use('/api', csrfProtection);
  app.use('/api/auth', authRoutes(config));
  app.use('/api/users', userRoutes);
  app.use('/api/menu', menuRoutes);
  app.use('/api/orders', orderRoutes);
  app.use('/api/tables', tableRoutes);
  app.use('/api/reservations', reservationRoutes());
  app.use('/api/events', reservationRoutes(true));
  app.use('/api/assistant', assistantRoutes);
  app.use('/api', (req, res, next) => next(new HttpError(404, 'API endpoint not found.')));
  app.use(express.static(fileURLToPath(new URL('../public', import.meta.url))));
  app.use((req, res, next) => next(new HttpError(404, 'Page not found.')));
  app.use(errorHandler);
  return app;
}
