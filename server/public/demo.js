const $ = id => document.getElementById(id);
let csrfToken = '';
let currentUser = null;
const inTenDays = new Date(); inTenDays.setDate(inTenDays.getDate() + 10);
$('date').value = `${inTenDays.getFullYear()}-${String(inTenDays.getMonth() + 1).padStart(2, '0')}-${String(inTenDays.getDate()).padStart(2, '0')}`;
const details = () => ({ tableId: $('table').value, date: $('date').value, time: $('time').value, guests: 2, type: 'Table', requirements: '' });
const record = () => $('record-id').value.trim() || 'RECORD_ID';
const menuItem = () => $('menu-id').value.trim() || 'MENU_ITEM_ID';
const soup = () => ({ name: 'Demo Soup', category: 'Starters', description: 'A warm vegetable soup.', ingredients: 'Carrot, onion, water', price: 7.25, dietary: ['Vegan', 'Vegetarian', 'Gluten-free'], available: true });
const examples = [
  ['Database health', () => ['GET', '/api/health']],
  ['Current login / session', () => ['GET', '/api/auth/me']],
  ['All menu items', () => ['GET', '/api/menu']],
  ['Filtered vegan menu under $10', () => ['GET', '/api/menu?dietary=Vegan&maxPrice=10']],
  ['Create menu item (admin)', () => ['POST', '/api/menu', soup()]],
  ['Read menu item', () => ['GET', `/api/menu/${record()}`]],
  ['Update menu item (admin)', () => ['PUT', `/api/menu/${record()}`, { ...soup(), price: 8.25 }]],
  ['Mark menu unavailable (admin)', () => ['PATCH', `/api/menu/${record()}/availability`, { available: false }]],
  ['Delete menu item (admin)', () => ['DELETE', `/api/menu/${record()}`]],
  ['Create pickup order', () => ['POST', '/api/orders', { method: 'Pickup', phone: '4035551234', items: [{ menuItemId: menuItem(), quantity: 1 }] }]],
  ['Create delivery order', () => ['POST', '/api/orders', { method: 'Delivery', phone: '4035551234', address: '123 Demo Street, Calgary', items: [{ menuItemId: menuItem(), quantity: 2 }] }]],
  ['List orders (own / all for admin)', () => ['GET', '/api/orders']],
  ['Read order', () => ['GET', `/api/orders/${record()}`]],
  ['Update order quantities', () => ['PATCH', `/api/orders/${record()}`, { items: [{ menuItemId: menuItem(), quantity: 3 }] }]],
  ['Add item to order', () => ['POST', `/api/orders/${record()}/items`, { menuItemId: menuItem(), quantity: 1 }]],
  ['Remove item from order', () => ['DELETE', `/api/orders/${record()}/items/${menuItem()}`]],
  ['Preparing status (admin)', () => ['PATCH', `/api/orders/${record()}/status`, { status: 'Preparing' }]],
  ['Cancel order', () => ['DELETE', `/api/orders/${record()}`]],
  ['Available tables', () => ['GET', `/api/tables/availability?date=${$('date').value}&time=${$('time').value}`]],
  ['Create reservation', () => ['POST', '/api/reservations', details()]],
  ['List reservations (own / all for admin)', () => ['GET', '/api/reservations']],
  ['Read reservation', () => ['GET', `/api/reservations/${record()}`]],
  ['Update reservation', () => ['PUT', `/api/reservations/${record()}`, { ...details(), guests: 3 }]],
  ['Approve reservation (admin)', () => ['PATCH', `/api/reservations/${record()}/status`, { status: 'Approved' }]],
  ['Cancel reservation', () => ['DELETE', `/api/reservations/${record()}`]],
  ['Create birthday event', () => ['POST', '/api/events', { ...details(), tableId: 'E1', guests: 12, type: 'Birthday party', requirements: 'Vegetarian menu and birthday cake' }]],
  ['List events', () => ['GET', '/api/events']],
  ['Update event', () => ['PUT', `/api/events/${record()}`, { ...details(), tableId: 'E1', guests: 14, type: 'Corporate gathering', requirements: 'Projector and vegetarian menu' }]],
  ['Cancel event', () => ['DELETE', `/api/events/${record()}`]],
  ['List users (admin)', () => ['GET', '/api/users']],
  ['Create user (admin)', () => ['POST', '/api/users', { name: 'Temporary Customer', email: 'temporary@example.com', phone: '', password: '', role: 'customer' }]],
  ['Read user', () => ['GET', `/api/users/${record()}`]],
  ['Update user name', () => ['PATCH', `/api/users/${record()}`, { name: 'Updated Demo Name' }]],
  ['Delete user', () => ['DELETE', `/api/users/${record()}`]],
  ['Assistant: vegetarian meals', () => ['POST', '/api/assistant', { question: 'What vegetarian meals do you have?' }]],
  ['Assistant: last order', () => ['POST', '/api/assistant', { question: 'What did I order last time?' }]],
  ['Invalid quantity (expect 400)', () => ['POST', '/api/orders', { method: 'Pickup', phone: '4035551234', items: [{ menuItemId: menuItem(), quantity: 0 }] }]]
];
examples.forEach(([name], index) => { const option = document.createElement('option'); option.value = index; option.textContent = name; $('preset').append(option); });
function loadExample() {
  const [method, path, body] = examples[Number($('preset').value)][1]();
  $('method').value = method; $('path').value = path; $('body').value = body ? JSON.stringify(body, null, 2) : '';
  $('request-label').textContent = '';
}
function identity(user) {
  currentUser = user;
  $('identity').textContent = user ? `${user.name} · ${user.role}` : 'Not logged in';
}
function renderResult(method, path, response, data) {
  $('status').textContent = `${response.status} ${response.statusText}`;
  $('status').className = response.ok ? 'ok' : 'fail';
  $('response-request').textContent = `${method} ${path}`;
  const safeData = { ...data }; delete safeData.csrfToken;
  $('response').textContent = JSON.stringify(safeData, null, 2);
  $('returned-ids').replaceChildren();
  const records = data.menu || data.orders || data.reservations || data.users || [data.item || data.order || data.reservation || data.user].filter(Boolean);
  for (const item of records) {
    if (!item.id) continue;
    const row = document.createElement('div'); row.className = 'id-row';
    const name = document.createElement('span'); name.textContent = item.name || item.type || item.status || 'Record';
    const id = document.createElement('code'); id.textContent = item.id;
    const use = document.createElement('button'); use.type = 'button'; use.textContent = 'Use record ID'; use.addEventListener('click', () => { $('record-id').value = item.id; });
    row.append(name, id, use);
    if (item.price !== undefined && item.category) {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'secondary'; button.textContent = 'Use menu ID'; button.addEventListener('click', () => { $('menu-id').value = item.id; }); row.append(button);
    }
    $('returned-ids').append(row);
  }
}
async function getToken() {
  const response = await fetch('/api/auth/csrf');
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Could not get CSRF token.');
  csrfToken = data.csrfToken;
}
async function call(method, path, body) {
  if (!path.startsWith('/api/') || path.includes('://')) throw new Error('Use a local /api/ path.');
  if (!['GET', 'HEAD'].includes(method) && !csrfToken) await getToken();
  const response = await fetch(path, { method, headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, ...(body === undefined || method === 'GET' ? {} : { body: JSON.stringify(body) }) });
  const data = await response.json();
  if (data.csrfToken) csrfToken = data.csrfToken;
  if (response.status === 401) identity(null);
  renderResult(method, path, response, data);
  return { response, data };
}
function report(error) { $('status').textContent = 'Request not sent'; $('status').className = 'fail'; $('response').textContent = error.message; }
async function authenticate(action) {
  const body = { email: $('email').value, password: $('password').value };
  if (action === 'register') body.name = $('name').value;
  const { response, data } = await call('POST', `/api/auth/${action}`, body);
  if (response.ok) { identity(data.user); $('password').value = ''; $('auth-notice').textContent = 'Login session saved. Refresh to verify it persists.'; }
}
$('auth-form').addEventListener('submit', event => { event.preventDefault(); authenticate('login').catch(report); });
$('register').addEventListener('click', () => { if ($('auth-form').reportValidity()) authenticate('register').catch(report); });
$('logout').addEventListener('click', async () => {
  try { const { response } = await call('POST', '/api/auth/logout'); if (response.ok) { csrfToken = ''; identity(null); $('auth-notice').textContent = 'Logged out.'; } } catch (error) { report(error); }
});
$('load').addEventListener('click', loadExample);
$('request-form').addEventListener('submit', event => {
  event.preventDefault();
  try { const body = $('body').value.trim() ? JSON.parse($('body').value) : undefined; call($('method').value, $('path').value.trim(), body).catch(report); } catch (error) { report(error); }
});
$('menu').addEventListener('click', () => call('GET', '/api/menu').catch(report));
$('health').addEventListener('click', () => call('GET', '/api/health').catch(report));
(async () => {
  try { await getToken(); const response = await fetch('/api/auth/me'); if (response.ok) identity((await response.json()).user); } catch (error) { report(error); }
})();
