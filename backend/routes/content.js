const express = require('express');
const multer = require('multer');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const fs = require('fs');
const { dbRun, dbGet, dbAll } = require('../database');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(__dirname, '..', '..', 'uploads', 'documents');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    cb(null, `${uuidv4()}${path.extname(file.originalname)}`);
  }
});

const upload = multer({ storage, limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ['.pdf', '.jpg', '.jpeg', '.png', '.doc', '.docx', '.txt'];
    cb(null, allowed.includes(path.extname(file.originalname).toLowerCase()));
  }
});

// ===================== NOTES =====================
router.get('/notes', authenticateToken, (req, res) => {
  const { subject_id, chapter_id } = req.query;
  let sql = 'SELECT n.*, s.name as subject_name, c.name as chapter_name FROM notes n LEFT JOIN subjects s ON n.subject_id = s.id LEFT JOIN chapters c ON n.chapter_id = c.id WHERE 1=1';
  const params = [];
  if (req.user.role !== 'admin') sql += ' AND n.is_published = 1';
  if (subject_id) { sql += ' AND n.subject_id = ?'; params.push(subject_id); }
  if (chapter_id) { sql += ' AND n.chapter_id = ?'; params.push(chapter_id); }
  sql += ' ORDER BY n.created_at DESC';
  res.json(dbAll(sql, params));
});

router.get('/notes/:id', authenticateToken, (req, res) => {
  const note = dbGet('SELECT n.*, s.name as subject_name, c.name as chapter_name FROM notes n LEFT JOIN subjects s ON n.subject_id = s.id LEFT JOIN chapters c ON n.chapter_id = c.id WHERE n.id = ?', [req.params.id]);
  if (!note) return res.status(404).json({ error: 'Not found' });
  if (!note.is_published && req.user.role !== 'admin' && note.user_id !== req.user.id) return res.status(403).json({ error: 'Not published' });
  res.json(note);
});

router.post('/notes', authenticateToken, (req, res) => {
  const { title, content, subject_id, chapter_id, is_published } = req.body;
  if (!title || !subject_id) return res.status(400).json({ error: 'Title and subject required' });
  const result = dbRun('INSERT INTO notes (title, content, subject_id, chapter_id, user_id, is_published) VALUES (?, ?, ?, ?, ?, ?)', [title, content || '', subject_id, chapter_id || null, req.user.id, is_published ? 1 : 0]);
  res.status(201).json({ id: result.lastInsertRowid, title, subject_id });
});

router.put('/notes/:id', authenticateToken, (req, res) => {
  const note = dbGet('SELECT * FROM notes WHERE id = ?', [req.params.id]);
  if (!note) return res.status(404).json({ error: 'Not found' });
  if (note.user_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Unauthorized' });
  const { title, content, chapter_id, is_published } = req.body;
  const updates = []; const vals = [];
  if (title !== undefined) { updates.push('title = ?'); vals.push(title); }
  if (content !== undefined) { updates.push('content = ?'); vals.push(content); }
  if (chapter_id !== undefined) { updates.push('chapter_id = ?'); vals.push(chapter_id); }
  if (is_published !== undefined) { updates.push('is_published = ?'); vals.push(is_published ? 1 : 0); }
  updates.push('updated_at = CURRENT_TIMESTAMP');
  vals.push(req.params.id);
  dbRun(`UPDATE notes SET ${updates.join(', ')} WHERE id = ?`, vals);
  res.json({ success: true });
});

router.delete('/notes/:id', authenticateToken, (req, res) => {
  const note = dbGet('SELECT * FROM notes WHERE id = ?', [req.params.id]);
  if (!note) return res.status(404).json({ error: 'Not found' });
  if (note.user_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Unauthorized' });
  dbRun('DELETE FROM notes WHERE id = ?', [req.params.id]);
  res.json({ success: true });
});

// ===================== VIDEOS =====================
router.get('/videos', authenticateToken, (req, res) => {
  const { subject_id, chapter_id } = req.query;
  let sql = 'SELECT v.*, s.name as subject_name, c.name as chapter_name FROM videos v LEFT JOIN subjects s ON v.subject_id = s.id LEFT JOIN chapters c ON v.chapter_id = c.id WHERE 1=1';
  const params = [];
  if (req.user.role !== 'admin') sql += ' AND v.is_published = 1';
  if (subject_id) { sql += ' AND v.subject_id = ?'; params.push(subject_id); }
  if (chapter_id) { sql += ' AND v.chapter_id = ?'; params.push(chapter_id); }
  sql += ' ORDER BY v.created_at DESC';
  res.json(dbAll(sql, params));
});

router.get('/videos/:id', authenticateToken, (req, res) => {
  const video = dbGet('SELECT v.*, s.name as subject_name, c.name as chapter_name FROM videos v LEFT JOIN subjects s ON v.subject_id = s.id LEFT JOIN chapters c ON v.chapter_id = c.id WHERE v.id = ?', [req.params.id]);
  if (!video) return res.status(404).json({ error: 'Not found' });
  res.json(video);
});

router.post('/videos', authenticateToken, (req, res) => {
  const { title, url, description, subject_id, chapter_id, language, is_published } = req.body;
  if (!title || !subject_id) return res.status(400).json({ error: 'Title and subject required' });
  const result = dbRun('INSERT INTO videos (title, url, description, subject_id, chapter_id, user_id, language, is_published) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [title, url || '', description || '', subject_id, chapter_id || null, req.user.id, language || 'english', is_published ? 1 : 0]);
  res.status(201).json({ id: result.lastInsertRowid, title });
});

router.put('/videos/:id', authenticateToken, (req, res) => {
  const video = dbGet('SELECT * FROM videos WHERE id = ?', [req.params.id]);
  if (!video) return res.status(404).json({ error: 'Not found' });
  if (video.user_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Unauthorized' });
  const { title, url, description, chapter_id, language, is_published } = req.body;
  const updates = []; const vals = [];
  if (title !== undefined) { updates.push('title = ?'); vals.push(title); }
  if (url !== undefined) { updates.push('url = ?'); vals.push(url); }
  if (description !== undefined) { updates.push('description = ?'); vals.push(description); }
  if (chapter_id !== undefined) { updates.push('chapter_id = ?'); vals.push(chapter_id); }
  if (language !== undefined) { updates.push('language = ?'); vals.push(language); }
  if (is_published !== undefined) { updates.push('is_published = ?'); vals.push(is_published ? 1 : 0); }
  vals.push(req.params.id);
  dbRun(`UPDATE videos SET ${updates.join(', ')} WHERE id = ?`, vals);
  res.json({ success: true });
});

router.delete('/videos/:id', authenticateToken, (req, res) => {
  const video = dbGet('SELECT * FROM videos WHERE id = ?', [req.params.id]);
  if (!video) return res.status(404).json({ error: 'Not found' });
  if (video.user_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Unauthorized' });
  dbRun('DELETE FROM videos WHERE id = ?', [req.params.id]);
  res.json({ success: true });
});

// ===================== FLASHCARDS =====================
router.get('/flashcards', authenticateToken, (req, res) => {
  const { subject_id, chapter_id } = req.query;
  let sql = 'SELECT f.*, s.name as subject_name, c.name as chapter_name FROM flashcards f LEFT JOIN subjects s ON f.subject_id = s.id LEFT JOIN chapters c ON f.chapter_id = c.id WHERE 1=1';
  const params = [];
  if (req.user.role !== 'admin') sql += ' AND f.is_published = 1';
  if (subject_id) { sql += ' AND f.subject_id = ?'; params.push(subject_id); }
  if (chapter_id) { sql += ' AND f.chapter_id = ?'; params.push(chapter_id); }
  sql += ' ORDER BY f.created_at DESC';
  res.json(dbAll(sql, params));
});

router.get('/flashcards/:id', authenticateToken, (req, res) => {
  const card = dbGet('SELECT * FROM flashcards WHERE id = ?', [req.params.id]);
  if (!card) return res.status(404).json({ error: 'Not found' });
  res.json(card);
});

router.post('/flashcards', authenticateToken, (req, res) => {
  const { question, answer, subject_id, chapter_id, is_published } = req.body;
  if (!question || !answer || !subject_id) return res.status(400).json({ error: 'Question, answer, and subject required' });
  const result = dbRun('INSERT INTO flashcards (question, answer, subject_id, chapter_id, user_id, is_published) VALUES (?, ?, ?, ?, ?, ?)', [question, answer, subject_id, chapter_id || null, req.user.id, is_published ? 1 : 0]);
  res.status(201).json({ id: result.lastInsertRowid, question });
});

router.put('/flashcards/:id', authenticateToken, (req, res) => {
  const card = dbGet('SELECT * FROM flashcards WHERE id = ?', [req.params.id]);
  if (!card) return res.status(404).json({ error: 'Not found' });
  if (card.user_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Unauthorized' });
  const { question, answer, chapter_id, is_published } = req.body;
  const updates = []; const vals = [];
  if (question !== undefined) { updates.push('question = ?'); vals.push(question); }
  if (answer !== undefined) { updates.push('answer = ?'); vals.push(answer); }
  if (chapter_id !== undefined) { updates.push('chapter_id = ?'); vals.push(chapter_id); }
  if (is_published !== undefined) { updates.push('is_published = ?'); vals.push(is_published ? 1 : 0); }
  vals.push(req.params.id);
  dbRun(`UPDATE flashcards SET ${updates.join(', ')} WHERE id = ?`, vals);
  res.json({ success: true });
});

router.delete('/flashcards/:id', authenticateToken, (req, res) => {
  const card = dbGet('SELECT * FROM flashcards WHERE id = ?', [req.params.id]);
  if (!card) return res.status(404).json({ error: 'Not found' });
  if (card.user_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Unauthorized' });
  dbRun('DELETE FROM flashcards WHERE id = ?', [req.params.id]);
  res.json({ success: true });
});

// ===================== DOCUMENTS =====================
router.get('/documents', authenticateToken, (req, res) => {
  const { subject_id, chapter_id } = req.query;
  let sql = 'SELECT d.*, s.name as subject_name, c.name as chapter_name FROM documents d LEFT JOIN subjects s ON d.subject_id = s.id LEFT JOIN chapters c ON d.chapter_id = c.id WHERE 1=1';
  const params = [];
  if (req.user.role !== 'admin') sql += ' AND d.is_published = 1';
  if (subject_id) { sql += ' AND d.subject_id = ?'; params.push(subject_id); }
  if (chapter_id) { sql += ' AND d.chapter_id = ?'; params.push(chapter_id); }
  sql += ' ORDER BY d.created_at DESC';
  res.json(dbAll(sql, params));
});

router.get('/documents/:id', authenticateToken, (req, res) => {
  const doc = dbGet('SELECT * FROM documents WHERE id = ?', [req.params.id]);
  if (!doc) return res.status(404).json({ error: 'Not found' });
  res.json(doc);
});

router.post('/documents', authenticateToken, upload.single('file'), (req, res) => {
  const { title, subject_id, chapter_id, doc_type, is_published } = req.body;
  if (!title || !subject_id) return res.status(400).json({ error: 'Title and subject required' });
  if (!req.file) return res.status(400).json({ error: 'File required' });
  const result = dbRun('INSERT INTO documents (title, file_path, file_name, file_size, file_type, subject_id, chapter_id, user_id, doc_type, is_published) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [title, req.file.filename, req.file.originalname, req.file.size, req.file.mimetype, subject_id, chapter_id || null, req.user.id, doc_type || 'reference', is_published ? 1 : 0]);
  res.status(201).json({ id: result.lastInsertRowid, title, filename: req.file.filename });
});

router.put('/documents/:id', authenticateToken, (req, res) => {
  const doc = dbGet('SELECT * FROM documents WHERE id = ?', [req.params.id]);
  if (!doc) return res.status(404).json({ error: 'Not found' });
  if (doc.user_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Unauthorized' });
  const { title, chapter_id, doc_type, is_published } = req.body;
  const updates = []; const vals = [];
  if (title !== undefined) { updates.push('title = ?'); vals.push(title); }
  if (chapter_id !== undefined) { updates.push('chapter_id = ?'); vals.push(chapter_id); }
  if (doc_type !== undefined) { updates.push('doc_type = ?'); vals.push(doc_type); }
  if (is_published !== undefined) { updates.push('is_published = ?'); vals.push(is_published ? 1 : 0); }
  vals.push(req.params.id);
  dbRun(`UPDATE documents SET ${updates.join(', ')} WHERE id = ?`, vals);
  res.json({ success: true });
});

router.delete('/documents/:id', authenticateToken, (req, res) => {
  const doc = dbGet('SELECT * FROM documents WHERE id = ?', [req.params.id]);
  if (!doc) return res.status(404).json({ error: 'Not found' });
  if (doc.user_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Unauthorized' });
  const fp = path.join(__dirname, '..', '..', 'uploads', 'documents', doc.file_path);
  if (fs.existsSync(fp)) fs.unlinkSync(fp);
  dbRun('DELETE FROM documents WHERE id = ?', [req.params.id]);
  res.json({ success: true });
});

router.get('/documents/download/:id', authenticateToken, (req, res) => {
  const doc = dbGet('SELECT * FROM documents WHERE id = ?', [req.params.id]);
  if (!doc) return res.status(404).json({ error: 'Not found' });
  const fp = path.join(__dirname, '..', '..', 'uploads', 'documents', doc.file_path);
  if (!fs.existsSync(fp)) return res.status(404).json({ error: 'File not found' });
  res.download(fp, doc.file_name);
});

module.exports = router;
