const express = require('express');
const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'ziad1234';
const ADMIN_PATH = process.env.ADMIN_PATH || 'admin-mentors-2026';

const DATA_DIR = path.join(__dirname, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const LEADS_FILE = path.join(DATA_DIR, 'leads.json');
const AVAIL_FILE = path.join(DATA_DIR, 'availability.json');
const DEVELOPERS_FILE = path.join(DATA_DIR, 'developers.json');

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(__dirname));

function ensureFile(filePath, defaultValue) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, JSON.stringify(defaultValue, null, 2));
  }
}

async function readJson(filePath, fallback) {
  try {
    const raw = await fsp.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    return fallback;
  }
}

async function writeJson(filePath, data) {
  await fsp.writeFile(filePath, JSON.stringify(data, null, 2));
}

function isValidPhone(phone) {
  if (!/^\d{11}$/.test(phone)) return false;
  return /^(010|011|012|015)\d{8}$/.test(phone);
}

function normalizeBudget(input) {
  const raw = String(input || '').replace(/,/g, '').trim();
  const value = Number(raw);
  if (!Number.isFinite(value)) return null;
  return value;
}

function requireAdmin(req, res, next) {
  const token = req.headers['x-admin-token'];
  if (!token || token !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
}

ensureFile(USERS_FILE, []);
ensureFile(LEADS_FILE, []);
ensureFile(AVAIL_FILE, []);
ensureFile(DEVELOPERS_FILE, [
  { id: 'dev-1', name: 'Sodic' },
  { id: 'dev-2', name: 'Hassan Allam' },
  { id: 'dev-3', name: 'Ora' },
  { id: 'dev-4', name: 'Orascom' },
  { id: 'dev-5', name: 'Madinet Masr' },
  { id: 'dev-6', name: 'Hyde Park' },
  { id: 'dev-7', name: 'Tatweer Misr' }
]);

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get('/filter', (req, res) => res.sendFile(path.join(__dirname, 'filter.html')));
app.get('/admin', (req, res) => res.status(404).send('Not Found'));
app.get(`/${ADMIN_PATH}`, (req, res) => res.sendFile(path.join(__dirname, 'admin.html')));

app.post('/api/admin/login', (req, res) => {
  const { password } = req.body;
  if (password === ADMIN_PASSWORD) {
    return res.json({ ok: true });
  }
  return res.status(401).json({ error: 'Wrong password.' });
});

app.post('/api/signup', async (req, res) => {
  const { username, password, phone, email } = req.body;

  if (!username || !password || !phone || !email) {
    return res.status(400).json({ error: 'All fields are required.' });
  }
  if (!isValidPhone(phone)) {
    return res.status(400).json({ error: 'Invalid phone number.' });
  }

  const users = await readJson(USERS_FILE, []);
  const exists = users.find((u) => u.username.toLowerCase() === String(username).toLowerCase());
  if (exists) {
    return res.status(409).json({ error: 'Username already exists.' });
  }

  const newUser = {
    id: `user-${Date.now()}`,
    username,
    password,
    phone,
    email,
    createdAt: new Date().toISOString()
  };

  users.push(newUser);
  await writeJson(USERS_FILE, users);

  res.json({ ok: true, user: { username, email, phone } });
});

app.get('/api/users', requireAdmin, async (req, res) => {
  const users = await readJson(USERS_FILE, []);
  res.json({ ok: true, users });
});

app.post('/api/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required.' });
  }

  const users = await readJson(USERS_FILE, []);
  const match = users.find(
    (u) => u.username.toLowerCase() === String(username).toLowerCase() && u.password === password
  );

  if (!match) {
    return res.status(401).json({ error: 'Invalid credentials.' });
  }

  res.json({ ok: true, user: { username: match.username, email: match.email, phone: match.phone } });
});

app.get('/api/developers', async (req, res) => {
  const developers = await readJson(DEVELOPERS_FILE, []);
  res.json({ ok: true, developers });
});

app.post('/api/developers', requireAdmin, async (req, res) => {
  const { name } = req.body;
  const trimmed = String(name || '').trim();
  if (!trimmed) {
    return res.status(400).json({ error: 'Developer name is required.' });
  }

  const developers = await readJson(DEVELOPERS_FILE, []);
  const exists = developers.find((dev) => dev.name.toLowerCase() === trimmed.toLowerCase());
  if (exists) {
    return res.status(409).json({ error: 'Developer already exists.' });
  }

  const newDeveloper = { id: `dev-${Date.now()}`, name: trimmed };
  developers.unshift(newDeveloper);
  await writeJson(DEVELOPERS_FILE, developers);
  res.json({ ok: true, developer: newDeveloper });
});

app.delete('/api/developers/:id', requireAdmin, async (req, res) => {
  const { id } = req.params;
  const developers = await readJson(DEVELOPERS_FILE, []);
  const next = developers.filter((dev) => dev.id !== id);
  await writeJson(DEVELOPERS_FILE, next);
  res.json({ ok: true });
});

app.get('/api/availability', async (req, res) => {
  const avail = await readJson(AVAIL_FILE, []);
  res.json({ ok: true, items: avail });
});

app.post('/api/availability', requireAdmin, async (req, res) => {
  const { destination, propertyType, budget, delivery, developer, notes } = req.body;
  if (!destination || !propertyType || !budget || !delivery || !developer) {
    return res
      .status(400)
      .json({ error: 'Destination, property type, developer, budget, and delivery are required.' });
  }

  const items = await readJson(AVAIL_FILE, []);
  const newItem = {
    id: `avail-${Date.now()}`,
    destination,
    propertyType,
    budget,
    delivery,
    developer: developer || '',
    notes: notes || ''
  };

  items.unshift(newItem);
  await writeJson(AVAIL_FILE, items);
  res.json({ ok: true, item: newItem });
});

app.delete('/api/availability/:id', requireAdmin, async (req, res) => {
  const { id } = req.params;
  const items = await readJson(AVAIL_FILE, []);
  const next = items.filter((item) => item.id !== id);
  await writeJson(AVAIL_FILE, next);
  res.json({ ok: true });
});

app.post('/api/requests', async (req, res) => {
  const {
    username,
    email,
    phone,
    password,
    destination,
    propertyType,
    developer,
    budget,
    delivery,
    lookingFor
  } = req.body;

  if (!username || !email || !phone) {
    return res.status(400).json({ error: 'Missing user info.' });
  }
  if (!isValidPhone(phone)) {
    return res.status(400).json({ error: 'Invalid phone number.' });
  }

  const budgetValue = normalizeBudget(budget);
  if (!budgetValue || budgetValue < 1000000 || budgetValue > 1000000000) {
    return res.status(400).json({ error: 'Budget must be between 1,000,000 and 1,000,000,000.' });
  }

  const leads = await readJson(LEADS_FILE, []);
  const newLead = {
    id: `lead-${Date.now()}`,
    username,
    email,
    phone,
    password: password || '',
    destination,
    propertyType,
    developer: developer || '',
    budget: budgetValue.toLocaleString('en-US'),
    delivery,
    lookingFor,
    createdAt: new Date().toISOString()
  };

  leads.unshift(newLead);
  await writeJson(LEADS_FILE, leads);

  res.json({ ok: true, lead: newLead });
});

app.get('/api/leads', requireAdmin, async (req, res) => {
  const leads = await readJson(LEADS_FILE, []);
  res.json({ ok: true, leads });
});

app.delete('/api/leads/:id', requireAdmin, async (req, res) => {
  const { id } = req.params;
  const leads = await readJson(LEADS_FILE, []);
  const next = leads.filter((lead) => lead.id !== id);
  await writeJson(LEADS_FILE, next);
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`Mentors Real Estate app running on http://localhost:${PORT}`);
});
