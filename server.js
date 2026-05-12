const express = require('express');
const Database = require('better-sqlite3');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'vault.db');

const db = new Database(DB_PATH);

db.exec(`
  CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    amount REAL NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Other',
    type TEXT NOT NULL CHECK(type IN ('expense','income')),
    date TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS budget (
    id INTEGER PRIMARY KEY CHECK(id = 1),
    monthly_limit REAL NOT NULL DEFAULT 5000
  );

  INSERT OR IGNORE INTO budget (id, monthly_limit) VALUES (1, 5000);
`);

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// GET transactions (optional ?month=YYYY-MM filter)
app.get('/api/transactions', (req, res) => {
  const { month } = req.query;
  let rows;
  if (month) {
    rows = db.prepare(
      "SELECT * FROM transactions WHERE strftime('%Y-%m', date) = ? ORDER BY date DESC, id DESC"
    ).all(month);
  } else {
    rows = db.prepare(
      'SELECT * FROM transactions ORDER BY date DESC, id DESC LIMIT 200'
    ).all();
  }
  res.json(rows);
});

// POST add transaction
app.post('/api/transactions', (req, res) => {
  const { amount, description, category, type, date } = req.body;
  if (!amount || !description || !type || !date) {
    return res.status(400).json({ error: 'Missing required fields' });
  }
  const stmt = db.prepare(
    'INSERT INTO transactions (amount, description, category, type, date) VALUES (?, ?, ?, ?, ?)'
  );
  const result = stmt.run(
    Math.abs(parseFloat(amount)),
    description.trim(),
    category || 'Other',
    type,
    date
  );
  const row = db.prepare('SELECT * FROM transactions WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json(row);
});

// DELETE transaction
app.delete('/api/transactions/:id', (req, res) => {
  const result = db.prepare('DELETE FROM transactions WHERE id = ?').run(req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Not found' });
  res.json({ success: true });
});

// GET budget
app.get('/api/budget', (req, res) => {
  const row = db.prepare('SELECT monthly_limit FROM budget WHERE id = 1').get();
  res.json(row);
});

// PUT budget
app.put('/api/budget', (req, res) => {
  const { monthly_limit } = req.body;
  if (!monthly_limit || isNaN(monthly_limit)) {
    return res.status(400).json({ error: 'Invalid budget' });
  }
  db.prepare('UPDATE budget SET monthly_limit = ? WHERE id = 1').run(parseFloat(monthly_limit));
  res.json({ monthly_limit: parseFloat(monthly_limit) });
});

// GET monthly summary
app.get('/api/summary', (req, res) => {
  const month = req.query.month || new Date().toISOString().slice(0, 7);
  const rows = db.prepare(`
    SELECT
      type,
      category,
      SUM(amount) as total,
      COUNT(*) as count
    FROM transactions
    WHERE strftime('%Y-%m', date) = ?
    GROUP BY type, category
    ORDER BY total DESC
  `).all(month);

  const income = rows.filter(r => r.type === 'income').reduce((s, r) => s + r.total, 0);
  const expenses = rows.filter(r => r.type === 'expense').reduce((s, r) => s + r.total, 0);
  const byCategory = rows.filter(r => r.type === 'expense').map(r => ({
    category: r.category,
    total: r.total,
    count: r.count
  }));

  // Daily breakdown for bar chart
  const daily = db.prepare(`
    SELECT date, SUM(CASE WHEN type='expense' THEN amount ELSE 0 END) as spent,
           SUM(CASE WHEN type='income' THEN amount ELSE 0 END) as earned
    FROM transactions
    WHERE strftime('%Y-%m', date) = ?
    GROUP BY date ORDER BY date
  `).all(month);

  res.json({ income, expenses, byCategory, daily });
});

// GET heatmap (last N weeks of daily expense totals)
app.get('/api/heatmap', (req, res) => {
  const weeks = parseInt(req.query.weeks) || 26;
  const rows = db.prepare(`
    SELECT date, SUM(amount) as total
    FROM transactions
    WHERE type = 'expense'
      AND date >= date('now', ?)
    GROUP BY date
    ORDER BY date
  `).all(`-${weeks * 7} days`);
  res.json(rows);
});

// Catch-all: serve index.html for client-side routing
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`VAULT running on http://localhost:${PORT}`);
});
