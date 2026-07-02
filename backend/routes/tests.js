const express = require('express');
const db = require('../../database');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

router.get('/', authenticateToken, (req, res) => {
  try {
    const { subject_id, chapter_id, published } = req.query;
    let query = 'SELECT t.*, s.name as subject_name, s.slug as subject_slug FROM tests t LEFT JOIN subjects s ON t.subject_id = s.id WHERE 1=1';
    const params = [];
    if (subject_id) { query += ' AND t.subject_id = ?'; params.push(subject_id); }
    if (chapter_id) { query += ' AND t.chapter_id = ?'; params.push(chapter_id); }
    if (published === '1') { query += ' AND t.is_published = 1'; }
    if (req.user.role !== 'admin') { query += ' AND t.is_published = 1'; }
    query += ' ORDER BY t.created_at DESC';
    const tests = db.prepare(query).all(...params);
    tests.forEach(t => {
      t.question_count = db.prepare('SELECT COUNT(*) as count FROM test_questions WHERE test_id = ?').get(t.id).count;
    });
    res.json(tests);
  } catch (err) { res.status(500).json({ error: 'Server error' }); }
});

router.get('/:id', authenticateToken, (req, res) => {
  try {
    const test = db.prepare('SELECT t.*, s.name as subject_name, s.slug as subject_slug FROM tests t LEFT JOIN subjects s ON t.subject_id = s.id WHERE t.id = ?').get(req.params.id);
    if (!test) return res.status(404).json({ error: 'Test not found' });
    test.questions = db.prepare('SELECT * FROM test_questions WHERE test_id = ? ORDER BY order_num ASC').all(test.id);
    res.json(test);
  } catch (err) { res.status(500).json({ error: 'Server error' }); }
});

router.post('/', authenticateToken, (req, res) => {
  try {
    const { title, subject_id, chapter_id, time_limit, is_published } = req.body;
    if (!subject_id) return res.status(400).json({ error: 'Subject required' });
    const result = db.prepare('INSERT INTO tests (title, subject_id, chapter_id, time_limit, author_id, is_published) VALUES (?, ?, ?, ?, ?, ?)')
      .run(title || 'Test', subject_id, chapter_id || null, time_limit || 0, req.user.id, is_published ? 1 : 0);
    res.status(201).json({ id: result.lastInsertRowid, message: 'Test created' });
  } catch (err) { res.status(500).json({ error: 'Server error' }); }
});

router.post('/:id/questions', authenticateToken, (req, res) => {
  try {
    const existing = db.prepare('SELECT * FROM tests WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Test not found' });
    if (existing.author_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Not authorized' });
    const { question, options, correct_answer, question_type } = req.body;
    if (!question || !options || !correct_answer) return res.status(400).json({ error: 'Question, options, and correct answer required' });
    const maxOrder = db.prepare('SELECT MAX(order_num) as max FROM test_questions WHERE test_id = ?').get(req.params.id);
    db.prepare('INSERT INTO test_questions (test_id, question, options, correct_answer, question_type, order_num) VALUES (?, ?, ?, ?, ?, ?)')
      .run(req.params.id, question, JSON.stringify(options), correct_answer, question_type || 'mcq', (maxOrder?.max || 0) + 1);
    res.status(201).json({ message: 'Question added' });
  } catch (err) { res.status(500).json({ error: 'Server error' }); }
});

router.delete('/:id', authenticateToken, (req, res) => {
  try {
    const existing = db.prepare('SELECT * FROM tests WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Test not found' });
    if (existing.author_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Not authorized' });
    db.prepare('DELETE FROM tests WHERE id = ?').run(req.params.id);
    res.json({ message: 'Test deleted' });
  } catch (err) { res.status(500).json({ error: 'Server error' }); }
});

router.post('/attempts', authenticateToken, (req, res) => {
  try {
    const { test_id, score, total_questions, percentage, answers, time_taken } = req.body;
    if (!test_id || score === undefined) return res.status(400).json({ error: 'Test ID and score required' });
    db.prepare('INSERT INTO test_attempts (student_id, test_id, score, total_questions, percentage, answers, time_taken) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(req.user.id, test_id, score, total_questions || 0, percentage || 0, JSON.stringify(answers || []), time_taken || 0);
    db.prepare('UPDATE users SET points_earned = points_earned + ?, xp = xp + ? WHERE id = ?').run(Math.round(percentage || 0) * 2, Math.round((percentage || 0) * 3), req.user.id);
    res.status(201).json({ message: 'Test attempt recorded' });
  } catch (err) { res.status(500).json({ error: 'Server error' }); }
});

router.get('/attempts/:student_id', authenticateToken, (req, res) => {
  try {
    if (req.user.id != req.params.student_id && req.user.role !== 'admin') return res.status(403).json({ error: 'Not authorized' });
    const attempts = db.prepare('SELECT ta.*, t.title as test_title FROM test_attempts ta LEFT JOIN tests t ON ta.test_id = t.id WHERE ta.student_id = ? ORDER BY ta.completed_at DESC').all(req.params.student_id);
    res.json(attempts);
  } catch (err) { res.status(500).json({ error: 'Server error' }); }
});

module.exports = router;
