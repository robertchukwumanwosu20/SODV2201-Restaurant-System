import { Router } from 'express';
import { MenuItem, publicMenu } from '../models.js';
import { requireLogin, requireAdmin } from '../middleware/auth.js';
import { categories, dietaryOptions } from '../config.js';
import { requireFields, menuInput, objectId, choice, HttpError } from '../validation.js';
const router = Router();
router.get('/', async (req, res) => {
  const filter = {};
  if (req.query.category) filter.category = choice(req.query.category, categories, 'Category');
  if (req.query.dietary) filter.dietary = choice(req.query.dietary, dietaryOptions, 'Dietary preference');
  if (req.query.maxPrice !== undefined) {
    const price = Number(req.query.maxPrice);
    if (typeof req.query.maxPrice !== 'string' || !Number.isFinite(price) || price < 0) throw new HttpError(400, 'Maximum price must be a nonnegative number.');
    filter.priceCents = { $lte: Math.round(price * 100) };
  }
  let items = await MenuItem.find(filter).sort({ category: 1, name: 1 });
  if (req.query.search !== undefined) {
    if (typeof req.query.search !== 'string' || req.query.search.length > 100) throw new HttpError(400, 'Search must be text of at most 100 characters.');
    const search = req.query.search.trim().toLowerCase();
    items = items.filter(item => item.name.toLowerCase().includes(search));
  }
  res.json({ menu: items.map(publicMenu) });
});
router.post('/', requireLogin, requireAdmin, async (req, res) => {
  const item = await MenuItem.create(menuInput(req.body));
  res.status(201).json({ item: publicMenu(item) });
});
router.param('id', (req, res, next, id) => { objectId(id); next(); });
async function findItem(id) {
  const item = await MenuItem.findById(id);
  if (!item) throw new HttpError(404, 'Menu item not found.');
  return item;
}
router.get('/:id', async (req, res) => res.json({ item: publicMenu(await findItem(req.params.id)) }));
router.put('/:id', requireLogin, requireAdmin, async (req, res) => {
  const item = await findItem(req.params.id);
  Object.assign(item, menuInput(req.body)); await item.save();
  res.json({ item: publicMenu(item) });
});
router.patch('/:id/availability', requireLogin, requireAdmin, async (req, res) => {
  requireFields(req.body, ['available']);
  if (typeof req.body.available !== 'boolean') throw new HttpError(400, 'Available must be true or false.');
  const item = await findItem(req.params.id); item.available = req.body.available; await item.save();
  res.json({ item: publicMenu(item) });
});
router.delete('/:id', requireLogin, requireAdmin, async (req, res) => {
  const result = await MenuItem.deleteOne({ _id: req.params.id });
  if (!result.deletedCount) throw new HttpError(404, 'Menu item not found.');
  res.json({ message: 'Menu item deleted. Existing orders keep their original details.' });
});
export default router;
