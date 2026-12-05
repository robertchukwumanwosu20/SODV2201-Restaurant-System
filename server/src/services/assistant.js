import { MenuItem, Order } from '../models.js';
export async function answerQuestion(question, userId) {
  const query = question.toLowerCase();
  const menu = await MenuItem.find({ available: true }).sort({ name: 1 });
  const describe = items => items.length ? items.map(item => `${item.name} ($${(item.priceCents / 100).toFixed(2)})`).join(', ') : 'No matching dishes are currently available.';
  if (/last|previous|history/.test(query)) {
    const order = await Order.findOne({ userId }).sort({ createdAt: -1 });
    return order ? `Your last order was ${order.items.map(item => `${item.quantity} × ${item.name}`).join(', ')}.` : 'You have not placed an order yet.';
  }
  if (/allerg|ingredient/.test(query)) return 'Ingredients are listed on every menu item. Please check with restaurant staff about allergies and cross-contamination before ordering.';
  if (/gluten/.test(query)) return describe(menu.filter(item => item.dietary.includes('Gluten-free')));
  if (/vegetarian|vegan/.test(query)) return describe(menu.filter(item => item.dietary.includes(query.includes('vegan') ? 'Vegan' : 'Vegetarian')));
  if (/special/.test(query)) return `Featured dish: ${describe(menu.filter(item => item.name === 'Chicken Alfredo'))}`;
  if (/dessert/.test(query)) return describe(menu.filter(item => item.category === 'Desserts'));
  if (/recommend|popular/.test(query)) {
    const previous = await Order.findOne({ userId, status: { $ne: 'Cancelled' } }).sort({ createdAt: -1 });
    const favourites = menu.filter(item => previous?.items.some(line => String(line.menuItemId) === item.id));
    return `Suggestions: ${describe(favourites.length ? favourites.slice(0, 2) : menu.filter(item => item.category === 'Mains').slice(0, 2))}`;
  }
  if (/hour|open/.test(query)) return 'We open daily from 11:00 to 22:00, except configured closure dates. Last seating is at 20:00.';
  if (/reserv|birthday|corporate/.test(query)) return 'Use reservations for a table or an event. Birthday parties and corporate gatherings can include special requirements. Each booking lasts two hours.';
  return 'Ask about specials, vegetarian or gluten-free meals, desserts, recommendations, your last order, hours or reservations.';
}
