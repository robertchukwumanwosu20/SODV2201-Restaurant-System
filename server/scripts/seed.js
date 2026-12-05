import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { readConfig } from '../src/config.js';
import { User, MenuItem, initialiseModels } from '../src/models.js';
import { email, password, text } from '../src/validation.js';
import { seedMenu } from './seedData.js';

try {
  const config = readConfig();
  const adminEmail = email(process.env.ADMIN_EMAIL);
  const adminPassword = password(process.env.ADMIN_PASSWORD);
  const name = text(process.env.ADMIN_NAME || 'Restaurant Admin', 'Admin name', 80);
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 10000 });
  await initialiseModels();
  const existing = await User.findOne({ email: adminEmail });
  if (existing && (existing.role !== 'admin' || !existing.active)) throw new Error('ADMIN_EMAIL already belongs to a customer or deleted account. Choose a different admin email.');
  if (!existing) {
    await User.create({ name, email: adminEmail, role: 'admin', passwordHash: await bcrypt.hash(adminPassword, 12) });
    console.log('Administrator created.');
  } else console.log('Administrator already exists; password unchanged.');
  for (const item of seedMenu) {
    await MenuItem.updateOne({ name: item.name }, { $setOnInsert: item }, { upsert: true });
  }
  console.log('Starter menu is ready. Existing menu records were not overwritten.');
} catch (error) {
  console.error('Seed failed:', error.name === 'MongooseServerSelectionError' ? 'Cannot reach MongoDB. Check MONGODB_URI.' : error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
