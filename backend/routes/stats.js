const express = require('express');
const { dbGet, dbAll } = require('../database');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

router.get('/admin', authenticateToken, (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });

  const tu = dbGet('SELECT COUNT(*) as c FROM users');
  const ts = dbGet("SELECT COUNT(*) as c FROM users WHERE role = 'student'");
  const subs = dbGet('SELECT COUNT(*) as c FROM subjects');
  const chs = dbGet('SELECT COUNT(*) as c FROM chapters');
  const notes = dbGet('SELECT COUNT(*) as c FROM notes');
  const vids = dbGet('SELECT COUNT(*) as c FROM videos');
  const fcs = dbGet('SELECT COUNT(*) as c FROM flashcards');
  const docs = dbGet('SELECT COUNT(*) as c FROM documents');
  const qs = dbGet('SELECT COUNT(*) as c FROM quizzes');
  const ts2 = dbGet('SELECT COUNT(*) as c FROM tests');
  const qa = dbGet('SELECT COUNT(*) as c FROM quiz_attempts');
  const ta = dbGet('SELECT COUNT(*) as c FROM test_attempts');
  const ach = dbGet('SELECT COUNT(*) as c FROM achievements');
  const pai = dbGet("SELECT COUNT(*) as c FROM ai_content_queue WHERE status = 'pending'");

  const recentUsers = dbAll('SELECT id, name, email, role, points, created_at FROM users ORDER BY created_at DESC LIMIT 10');
  const recentActivity = dbAll('SELECT a.*, u.name as user_name FROM activity_log a JOIN users u ON a.user_id = u.id ORDER BY a.created_at DESC LIMIT 20');
  const quizStats = dbAll("SELECT DATE(created_at) as date, COUNT(*) as attempts, AVG(percentage) as avg_score FROM quiz_attempts WHERE created_at >= DATE('now', '-7 days') GROUP BY DATE(created_at) ORDER BY date");
  const subjectContent = dbAll(`
    SELECT s.name, s.slug,
      (SELECT COUNT(*) FROM notes WHERE subject_id = s.id) as notes,
      (SELECT COUNT(*) FROM videos WHERE subject_id = s.id) as videos,
      (SELECT COUNT(*) FROM flashcards WHERE subject_id = s.id) as flashcards,
      (SELECT COUNT(*) FROM documents WHERE subject_id = s.id) as documents
    FROM subjects s ORDER BY s.id
  `);

  res.json({
    users: { total: tu?.c || 0, students: ts?.c || 0 },
    content: { subjects: subs?.c || 0, chapters: chs?.c || 0, notes: notes?.c || 0, videos: vids?.c || 0, flashcards: fcs?.c || 0, documents: docs?.c || 0 },
    assessments: { quizzes: qs?.c || 0, tests: ts2?.c || 0, quizAttempts: qa?.c || 0, testAttempts: ta?.c || 0 },
    achievements: ach?.c || 0, pendingAI: pai?.c || 0,
    recentUsers, recentActivity: recentActivity.map(a => { try { a.data = JSON.parse(a.data || '{}'); } catch(e) { a.data = {}; } return a; }),
    quizStats, subjectContent
  });
});

router.get('/users', authenticateToken, (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  const users = dbAll('SELECT id, name, email, role, xp, level, points, streak, study_time, created_at FROM users ORDER BY created_at DESC');
  const enriched = users.map(u => {
    const cc = dbGet('SELECT COUNT(*) as c FROM progress WHERE user_id = ? AND completed = 1', [u.id]);
    const qa = dbGet('SELECT COALESCE(AVG(percentage), 0) as avg FROM quiz_attempts WHERE user_id = ?', [u.id]);
    return { ...u, completedChapters: cc?.c || 0, avgQuizScore: Math.round(qa?.avg || 0) };
  });
  res.json(enriched);
});

router.put('/users/:id/role', authenticateToken, (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  const { role } = req.body;
  if (!['student', 'admin'].includes(role)) return res.status(400).json({ error: 'Invalid role' });
  dbRun('UPDATE users SET role = ? WHERE id = ?', [role, req.params.id]);
  res.json({ success: true });
});

router.delete('/users/:id', authenticateToken, (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  if (parseInt(req.params.id) === req.user.id) return res.status(400).json({ error: 'Cannot delete yourself' });
  dbRun('DELETE FROM users WHERE id = ?', [req.params.id]);
  res.json({ success: true });
});

function dbRun(sql, params) {
  const { dbRun: dr } = require('../database');
  return dr(sql, params);
}

module.exports = router;
