const express = require('express');
const db = require('../../database');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

router.get('/', authenticateToken, (req, res) => {
  try {
    const { subject_id, chapter_id, published } = req.query;
    let query = 'SELECT q.*, s.name as subject_name, s.slug as subject_slug FROM quizzes q LEFT JOIN subjects s ON q.subject_id = s.id WHERE 1=1';
    const params = [];
    if (subject_id) { query += ' AND q.subject_id = ?'; params.push(subject_id); }
    if (chapter_id) { query += ' AND q.chapter_id = ?'; params.push(chapter_id); }
    if (published === '1') { query += ' AND q.is_published = 1'; }
    if (req.user.role !== 'admin') { query += ' AND q.is_published = 1'; }
    query += ' ORDER BY q.created_at DESC';
    const quizzes = db.prepare(query).all(...params);
    quizzes.forEach(q => {
      q.question_count = db.prepare('SELECT COUNT(*) as count FROM quiz_questions WHERE quiz_id = ?').get(q.id).count;
    });
    res.json(quizzes);
  } catch (err) { res.status(500).json({ error: 'Server error' }); }
});

router.get('/:id', authenticateToken, (req, res) => {
  try {
    const quiz = db.prepare('SELECT q.*, s.name as subject_name, s.slug as subject_slug FROM quizzes q LEFT JOIN subjects s ON q.subject_id = s.id WHERE q.id = ?').get(req.params.id);
    if (!quiz) return res.status(404).json({ error: 'Quiz not found' });
    quiz.questions = db.prepare('SELECT * FROM quiz_questions WHERE quiz_id = ? ORDER BY order_num ASC').all(quiz.id);
    res.json(quiz);
  } catch (err) { res.status(500).json({ error: 'Server error' }); }
});

router.post('/', authenticateToken, (req, res) => {
  try {
    const { title, subject_id, chapter_id, is_published } = req.body;
    if (!subject_id) return res.status(400).json({ error: 'Subject required' });
    const result = db.prepare('INSERT INTO quizzes (title, subject_id, chapter_id, author_id, is_published) VALUES (?, ?, ?, ?, ?)')
      .run(title || 'Quiz', subject_id, chapter_id || null, req.user.id, is_published ? 1 : 0);
    res.status(201).json({ id: result.lastInsertRowid, message: 'Quiz created' });
  } catch (err) { res.status(500).json({ error: 'Server error' }); }
});

router.post('/:id/questions', authenticateToken, (req, res) => {
  try {
    const existing = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Quiz not found' });
    if (existing.author_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Not authorized' });
    const { question, options, correct_answer, question_type } = req.body;
    if (!question || !options || !correct_answer) return res.status(400).json({ error: 'Question, options, and correct answer required' });
    const maxOrder = db.prepare('SELECT MAX(order_num) as max FROM quiz_questions WHERE quiz_id = ?').get(req.params.id);
    db.prepare('INSERT INTO quiz_questions (quiz_id, question, options, correct_answer, question_type, order_num) VALUES (?, ?, ?, ?, ?, ?)')
      .run(req.params.id, question, JSON.stringify(options), correct_answer, question_type || 'mcq', (maxOrder?.max || 0) + 1);
    res.status(201).json({ message: 'Question added' });
  } catch (err) { res.status(500).json({ error: 'Server error' }); }
});

router.delete('/:id', authenticateToken, (req, res) => {
  try {
    const existing = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Quiz not found' });
    if (existing.author_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Not authorized' });
    db.prepare('DELETE FROM quizzes WHERE id = ?').run(req.params.id);
    res.json({ message: 'Quiz deleted' });
  } catch (err) { res.status(500).json({ error: 'Server error' }); }
});

router.post('/attempts', authenticateToken, (req, res) => {
  try {
    const { quiz_id, score, total_questions, percentage, answers } = req.body;
    if (!quiz_id || score === undefined) return res.status(400).json({ error: 'Quiz ID and score required' });
    db.prepare('INSERT INTO quiz_attempts (student_id, quiz_id, score, total_questions, percentage, answers) VALUES (?, ?, ?, ?, ?, ?)')
      .run(req.user.id, quiz_id, score, total_questions || 0, percentage || 0, JSON.stringify(answers || []));
    db.prepare('UPDATE users SET points_earned = points_earned + ?, xp = xp + ? WHERE id = ?').run(Math.round(percentage || 0), Math.round((percentage || 0) * 2), req.user.id);
    res.status(201).json({ message: 'Quiz attempt recorded' });
  } catch (err) { res.status(500).json({ error: 'Server error' }); }
});

router.get('/attempts/:student_id', authenticateToken, (req, res) => {
  try {
    if (req.user.id != req.params.student_id && req.user.role !== 'admin') return res.status(403).json({ error: 'Not authorized' });
    const attempts = db.prepare('SELECT qa.*, q.title as quiz_title FROM quiz_attempts qa LEFT JOIN quizzes q ON qa.quiz_id = q.id WHERE qa.student_id = ? ORDER BY qa.completed_at DESC').all(req.params.student_id);
    res.json(attempts);
  } catch (err) { res.status(500).json({ error: 'Server error' }); }
});

module.exports = router;
