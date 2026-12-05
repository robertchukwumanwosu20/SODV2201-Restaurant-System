import mongoose from 'mongoose';
import { createApp } from './app.js';
import { readConfig } from './config.js';
import { initialiseModels } from './models.js';

let server;
try {
  const config = readConfig();
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 10000 });
  await initialiseModels();
  const app = createApp(config);
  server = app.listen(config.port, () => console.log(`Maple Table API and demo: ${config.origin}`));
  server.on('error', async error => {
    console.error(error.code === 'EADDRINUSE' ? 'Port is already in use. Stop the other server or change PORT and APP_ORIGIN together.' : 'Server could not start.');
    await mongoose.disconnect(); process.exitCode = 1;
  });
  async function stop() {
    server.close(async () => { await app.locals.sessionStore.close(); await mongoose.disconnect(); process.exit(0); });
  }
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
} catch (error) {
  console.error('Startup failed:', error.name === 'MongooseServerSelectionError' ? 'Cannot reach MongoDB. Start MongoDB or check MONGODB_URI.' : error.message);
  await mongoose.disconnect(); process.exitCode = 1;
}
