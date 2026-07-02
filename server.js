const express = require('express');
const cors = require('cors');
const path = require('path');
const { initializeDatabase } = require('./backend/database');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Serve static files (prevent auto-serving index.html so our custom / route works)
app.use(express.static(path.join(__dirname, 'public'), { index: false }));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Routes
app.use('/api/auth', require('./backend/routes/auth'));
app.use('/api/subjects', require('./backend/routes/subjects'));
app.use('/api/content', require('./backend/routes/content'));
app.use('/api', require('./backend/routes/quizTest'));
app.use('/api/progress', require('./backend/routes/progress'));
app.use('/api/ai', require('./backend/routes/ai'));
app.use('/api/admin', require('./backend/routes/admin'));
app.use('/api/stats', require('./backend/routes/stats'));

// Serve landing page at root
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'home.html'));
});

// Serve student dashboard
app.get('/app', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Serve admin panel
app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin', 'index.html'));
});

// Global error handler
app.use((err, req, res, next) => {
  console.error('Server Error:', err);
  if (req.path.startsWith('/api/')) return res.status(500).json({ error: 'Internal server error' });
  res.status(500).send('Internal server error');
});

// Fallback to landing page
app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'API endpoint not found' });
  res.sendFile(path.join(__dirname, 'public', 'home.html'));
});

async function start() {
  await initializeDatabase();
  app.listen(PORT, () => {
    console.log(`\n  🎓 SmartGrade 10 Server Running`);
    console.log(`  ─────────────────────────────`);
    console.log(`  🏠 Home:     http://localhost:${PORT}`);
    console.log(`  🔐 Login:    http://localhost:${PORT}/login.html`);
    console.log(`  📚 Dashboard: http://localhost:${PORT}/app`);
    console.log(`  ⚙️  Admin:    http://localhost:${PORT}/admin`);
    console.log(`  📡 API:      http://localhost:${PORT}/api`);
    console.log(`\n  Sample Accounts:`);
    console.log(`  ──────────────`);
    console.log(`  Admin:   admin@smartgrade.com / admin123`);
    console.log(`  Student: student@smartgrade.com / student123`);
    console.log(`\n  Server started successfully!\n`);
  });
}

start();
