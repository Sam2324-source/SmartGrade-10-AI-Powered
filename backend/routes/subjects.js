const express = require('express');
const { dbRun, dbGet, dbAll, dbExec } = require('../database');
const { authenticateToken, requireAdmin } = require('../middleware/auth');

const router = express.Router();

router.get('/', authenticateToken, (req, res) => {
  const subjects = dbAll('SELECT * FROM subjects ORDER BY id');
  const result = subjects.map(sub => {
    const chapters = dbAll('SELECT * FROM chapters WHERE subject_id = ? ORDER BY number', [sub.id]);
    return { ...sub, chapters };
  });
  res.json(result);
});

router.get('/:id', authenticateToken, (req, res) => {
  const sub = dbGet('SELECT * FROM subjects WHERE id = ?', [req.params.id]);
  if (!sub) return res.status(404).json({ error: 'Subject not found' });
  sub.chapters = dbAll('SELECT * FROM chapters WHERE subject_id = ? ORDER BY number', [sub.id]);
  res.json(sub);
});

router.get('/slug/:slug', authenticateToken, (req, res) => {
  const sub = dbGet('SELECT * FROM subjects WHERE slug = ?', [req.params.slug]);
  if (!sub) return res.status(404).json({ error: 'Subject not found' });
  sub.chapters = dbAll('SELECT * FROM chapters WHERE subject_id = ? ORDER BY number', [sub.id]);
  res.json(sub);
});

router.post('/', authenticateToken, requireAdmin, (req, res) => {
  const { name, slug, icon, color } = req.body;
  if (!name || !slug) return res.status(400).json({ error: 'Name and slug required' });
  const existing = dbGet('SELECT id FROM subjects WHERE slug = ?', [slug]);
  if (existing) return res.status(409).json({ error: 'Subject slug already exists' });
  const result = dbRun('INSERT INTO subjects (name, slug, icon, color) VALUES (?, ?, ?, ?)', [name, slug, icon || '', color || '']);
  res.status(201).json({ id: result.lastInsertRowid, name, slug });
});

router.put('/:id', authenticateToken, requireAdmin, (req, res) => {
  const { name, icon, color } = req.body;
  const updates = []; const vals = [];
  if (name) { updates.push('name = ?'); vals.push(name); }
  if (icon !== undefined) { updates.push('icon = ?'); vals.push(icon); }
  if (color !== undefined) { updates.push('color = ?'); vals.push(color); }
  if (updates.length === 0) return res.status(400).json({ error: 'No fields' });
  vals.push(req.params.id);
  dbRun(`UPDATE subjects SET ${updates.join(', ')} WHERE id = ?`, vals);
  res.json({ success: true });
});

router.delete('/:id', authenticateToken, requireAdmin, (req, res) => {
  dbRun('DELETE FROM subjects WHERE id = ?', [req.params.id]);
  res.json({ success: true });
});

router.get('/:slug/stats', authenticateToken, (req, res) => {
  const sub = dbGet('SELECT * FROM subjects WHERE slug = ?', [req.params.slug]);
  if (!sub) return res.status(404).json({ error: 'Subject not found' });
  const chapters = dbAll('SELECT id FROM chapters WHERE subject_id = ?', [sub.id]);
  const ids = chapters.map(c => c.id);
  let progress = 0;
  if (ids.length > 0) {
    const ph = ids.map(() => '?').join(',');
    const sum = dbGet(`SELECT COALESCE(SUM(progress), 0) as s FROM progress WHERE user_id = ? AND chapter_id IN (${ph})`, [req.user.id, ...ids]);
    progress = Math.round((sum?.s || 0) / ids.length);
  }
  res.json({ progress, totalChapters: ids.length });
});

router.get('/:subjectId/chapters', authenticateToken, (req, res) => {
  res.json(dbAll('SELECT * FROM chapters WHERE subject_id = ? ORDER BY number', [req.params.subjectId]));
});

router.post('/:subjectId/chapters', authenticateToken, requireAdmin, (req, res) => {
  const { number, name } = req.body;
  if (!number || !name) return res.status(400).json({ error: 'Number and name required' });
  const result = dbRun('INSERT INTO chapters (subject_id, number, name) VALUES (?, ?, ?)', [req.params.subjectId, number, name]);
  res.status(201).json({ id: result.lastInsertRowid, subject_id: parseInt(req.params.subjectId), number, name });
});

router.put('/chapters/:id', authenticateToken, requireAdmin, (req, res) => {
  const { name, number } = req.body;
  if (name) dbRun('UPDATE chapters SET name = ? WHERE id = ?', [name, req.params.id]);
  if (number) dbRun('UPDATE chapters SET number = ? WHERE id = ?', [number, req.params.id]);
  res.json({ success: true });
});

router.delete('/chapters/:id', authenticateToken, requireAdmin, (req, res) => {
  dbRun('DELETE FROM chapters WHERE id = ?', [req.params.id]);
  res.json({ success: true });
});

module.exports = router;
