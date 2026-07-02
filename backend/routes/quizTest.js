const express = require('express');
const { dbRun, dbGet, dbAll } = require('../database');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

// ===================== QUIZZES =====================
router.get('/quizzes', authenticateToken, (req, res) => {
  const { subject_id } = req.query;
  let sql = 'SELECT q.*, s.name as subject_name, c.name as chapter_name FROM quizzes q LEFT JOIN subjects s ON q.subject_id = s.id LEFT JOIN chapters c ON q.chapter_id = c.id WHERE 1=1';
  const params = [];
  if (req.user.role !== 'admin') sql += ' AND q.is_published = 1';
  if (subject_id) { sql += ' AND q.subject_id = ?'; params.push(subject_id); }
  sql += ' ORDER BY q.created_at DESC';
  res.json(dbAll(sql, params));
});

router.get('/quizzes/:id', authenticateToken, (req, res) => {
  const quiz = dbGet('SELECT q.*, s.name as subject_name FROM quizzes q LEFT JOIN subjects s ON q.subject_id = s.id WHERE q.id = ?', [req.params.id]);
  if (!quiz) return res.status(404).json({ error: 'Not found' });
  try { quiz.questions = JSON.parse(quiz.questions || '[]'); } catch(e) { quiz.questions = []; }
  res.json(quiz);
});

router.post('/quizzes', authenticateToken, (req, res) => {
  const { title, subject_id, chapter_id, questions, quiz_type, is_published } = req.body;
  if (!subject_id) return res.status(400).json({ error: 'Subject required' });
  const qs = JSON.stringify(questions || []);
  const result = dbRun('INSERT INTO quizzes (title, subject_id, chapter_id, user_id, questions, question_count, quiz_type, is_published) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [title || 'Quiz', subject_id, chapter_id || null, req.user.id, qs, (questions || []).length, quiz_type || 'mcq', is_published ? 1 : 0]);
  res.status(201).json({ id: result.lastInsertRowid });
});

router.put('/quizzes/:id', authenticateToken, (req, res) => {
  const quiz = dbGet('SELECT * FROM quizzes WHERE id = ?', [req.params.id]);
  if (!quiz) return res.status(404).json({ error: 'Not found' });
  if (quiz.user_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Unauthorized' });
  const { title, questions, quiz_type, is_published } = req.body;
  const updates = []; const vals = [];
  if (title !== undefined) { updates.push('title = ?'); vals.push(title); }
  if (questions !== undefined) { updates.push('questions = ?, question_count = ?'); vals.push(JSON.stringify(questions)); vals.push(questions.length); }
  if (quiz_type !== undefined) { updates.push('quiz_type = ?'); vals.push(quiz_type); }
  if (is_published !== undefined) { updates.push('is_published = ?'); vals.push(is_published ? 1 : 0); }
  vals.push(req.params.id);
  dbRun(`UPDATE quizzes SET ${updates.join(', ')} WHERE id = ?`, vals);
  res.json({ success: true });
});

router.delete('/quizzes/:id', authenticateToken, (req, res) => {
  const quiz = dbGet('SELECT * FROM quizzes WHERE id = ?', [req.params.id]);
  if (!quiz) return res.status(404).json({ error: 'Not found' });
  if (quiz.user_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Unauthorized' });
  dbRun('DELETE FROM quizzes WHERE id = ?', [req.params.id]);
  res.json({ success: true });
});

router.post('/quizzes/:id/attempt', authenticateToken, (req, res) => {
  const quiz = dbGet('SELECT * FROM quizzes WHERE id = ?', [req.params.id]);
  if (!quiz) return res.status(404).json({ error: 'Not found' });
  const { answers } = req.body;
  let questions = [];
  try { questions = JSON.parse(quiz.questions || '[]'); } catch(e) {}
  let score = 0;
  if (answers && Array.isArray(answers)) answers.forEach((ans, i) => { if (questions[i]) { const ca = questions[i].answer !== undefined ? questions[i].answer : (questions[i].correct !== undefined ? questions[i].options[questions[i].correct] : questions[i].correctAnswer); if (ans === ca) score++; } });
  const total = questions.length;
  const percentage = total > 0 ? Math.round((score / total) * 100) : 0;
  dbRun('INSERT INTO quiz_attempts (user_id, quiz_id, subject_id, score, total, percentage, answers) VALUES (?, ?, ?, ?, ?, ?, ?)', [req.user.id, quiz.id, quiz.subject_id, score, total, percentage, JSON.stringify(answers || [])]);
  res.json({ score, total, percentage });
});

router.post('/quiz-attempts', authenticateToken, (req, res) => {
  const { subject_id, score, total, percentage, answers } = req.body;
  dbRun('INSERT INTO quiz_attempts (user_id, subject_id, score, total, percentage, answers) VALUES (?, ?, ?, ?, ?, ?)', [req.user.id, subject_id || null, score || 0, total || 0, percentage || 0, JSON.stringify(answers || [])]);
  res.json({ success: true });
});

router.get('/quiz-attempts', authenticateToken, (req, res) => {
  res.json(dbAll('SELECT qa.*, s.name as subject_name FROM quiz_attempts qa LEFT JOIN subjects s ON qa.subject_id = s.id WHERE qa.user_id = ? ORDER BY qa.created_at DESC', [req.user.id]));
});

// ===================== TESTS =====================
router.get('/tests', authenticateToken, (req, res) => {
  const { subject_id } = req.query;
  let sql = 'SELECT t.*, s.name as subject_name, c.name as chapter_name FROM tests t LEFT JOIN subjects s ON t.subject_id = s.id LEFT JOIN chapters c ON t.chapter_id = c.id WHERE 1=1';
  const params = [];
  if (req.user.role !== 'admin') sql += ' AND t.is_published = 1';
  if (subject_id) { sql += ' AND t.subject_id = ?'; params.push(subject_id); }
  sql += ' ORDER BY t.created_at DESC';
  res.json(dbAll(sql, params));
});

router.get('/tests/:id', authenticateToken, (req, res) => {
  const test = dbGet('SELECT t.*, s.name as subject_name FROM tests t LEFT JOIN subjects s ON t.subject_id = s.id WHERE t.id = ?', [req.params.id]);
  if (!test) return res.status(404).json({ error: 'Not found' });
  try { test.questions = JSON.parse(test.questions || '[]'); } catch(e) { test.questions = []; }
  res.json(test);
});

router.post('/tests', authenticateToken, (req, res) => {
  const { title, subject_id, chapter_id, questions, time_limit, is_published } = req.body;
  if (!subject_id) return res.status(400).json({ error: 'Subject required' });
  const qs = JSON.stringify(questions || []);
  const result = dbRun('INSERT INTO tests (title, subject_id, chapter_id, user_id, questions, question_count, time_limit, is_published) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [title || 'Test', subject_id, chapter_id || null, req.user.id, qs, (questions || []).length, time_limit || 30, is_published ? 1 : 0]);
  res.status(201).json({ id: result.lastInsertRowid });
});

router.put('/tests/:id', authenticateToken, (req, res) => {
  const test = dbGet('SELECT * FROM tests WHERE id = ?', [req.params.id]);
  if (!test) return res.status(404).json({ error: 'Not found' });
  if (test.user_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Unauthorized' });
  const { title, questions, time_limit, is_published } = req.body;
  const updates = []; const vals = [];
  if (title !== undefined) { updates.push('title = ?'); vals.push(title); }
  if (questions !== undefined) { updates.push('questions = ?, question_count = ?'); vals.push(JSON.stringify(questions)); vals.push(questions.length); }
  if (time_limit !== undefined) { updates.push('time_limit = ?'); vals.push(time_limit); }
  if (is_published !== undefined) { updates.push('is_published = ?'); vals.push(is_published ? 1 : 0); }
  vals.push(req.params.id);
  dbRun(`UPDATE tests SET ${updates.join(', ')} WHERE id = ?`, vals);
  res.json({ success: true });
});

router.delete('/tests/:id', authenticateToken, (req, res) => {
  const test = dbGet('SELECT * FROM tests WHERE id = ?', [req.params.id]);
  if (!test) return res.status(404).json({ error: 'Not found' });
  if (test.user_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Unauthorized' });
  dbRun('DELETE FROM tests WHERE id = ?', [req.params.id]);
  res.json({ success: true });
});

router.post('/tests/:id/attempt', authenticateToken, (req, res) => {
  const test = dbGet('SELECT * FROM tests WHERE id = ?', [req.params.id]);
  if (!test) return res.status(404).json({ error: 'Not found' });
  const { answers, time_taken } = req.body;
  let questions = [];
  try { questions = JSON.parse(test.questions || '[]'); } catch(e) {}
  let score = 0;
  if (answers && Array.isArray(answers)) answers.forEach((ans, i) => { if (questions[i]) { const ca = questions[i].answer !== undefined ? questions[i].answer : (questions[i].correct !== undefined ? questions[i].options[questions[i].correct] : questions[i].correctAnswer); if (ans === ca) score++; } });
  const total = questions.length;
  const percentage = total > 0 ? Math.round((score / total) * 100) : 0;
  dbRun('INSERT INTO test_attempts (user_id, test_id, subject_id, score, total, percentage, answers, time_taken) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [req.user.id, test.id, test.subject_id, score, total, percentage, JSON.stringify(answers || []), time_taken || 0]);
  res.json({ score, total, percentage });
});

router.post('/test-attempts', authenticateToken, (req, res) => {
  const { test_id, score, total_questions, percentage, answers, time_taken } = req.body;
  const test = test_id ? dbGet('SELECT * FROM tests WHERE id = ?', [test_id]) : null;
  const subject_id = test ? test.subject_id : null;
  dbRun('INSERT INTO test_attempts (user_id, student_id, test_id, subject_id, score, total, total_questions, percentage, answers, time_taken) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [req.user.id, req.user.id, test_id || null, subject_id, score || 0, total_questions || 0, total_questions || 0, percentage || 0, JSON.stringify(answers || []), time_taken || 0]);
  res.json({ success: true, score, total: total_questions, percentage });
});

router.get('/test-attempts', authenticateToken, (req, res) => {
  res.json(dbAll('SELECT ta.*, s.name as subject_name FROM test_attempts ta LEFT JOIN subjects s ON ta.subject_id = s.id WHERE ta.user_id = ? ORDER BY ta.created_at DESC', [req.user.id]));
});

module.exports = router;
