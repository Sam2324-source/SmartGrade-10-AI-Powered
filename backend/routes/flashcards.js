const express = require('express');
const db = require('../../database');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

router.get('/', authenticateToken, (req, res) => {
  try {
    const { subject_id, chapter_id, published } = req.query;
    let query = 'SELECT f.*, s.name as subject_name, s.slug as subject_slug, c.name as chapter_name FROM flashcards f LEFT JOIN subjects s ON f.subject_id = s.id LEFT JOIN chapters c ON f.chapter_id = c.id WHERE 1=1';
    const params = [];
    if (subject_id) { query += ' AND f.subject_id = ?'; params.push(subject_id); }
    if (chapter_id) { query += ' AND f.chapter_id = ?'; params.push(chapter_id); }
    if (published === '1') { query += ' AND f.is_published = 1'; }
    if (req.user.role !== 'admin') { query += ' AND f.is_published = 1'; }
    query += ' ORDER BY f.created_at DESC';
    res.json(db.prepare(query).all(...params));
  } catch (err) { res.status(500).json({ error: 'Server error' }); }
});

router.get('/:id', authenticateToken, (req, res) => {
  try {
    const fc = db.prepare('SELECT f.*, s.name as subject_name, s.slug as subject_slug, c.name as chapter_name FROM flashcards f LEFT JOIN subjects s ON f.subject_id = s.id LEFT JOIN chapters c ON f.chapter_id = c.id WHERE f.id = ?').get(req.params.id);
    if (!fc) return res.status(404).json({ error: 'Flashcard not found' });
    res.json(fc);
  } catch (err) { res.status(500).json({ error: 'Server error' }); }
});

router.post('/', authenticateToken, (req, res) => {
  try {
    const { question, answer, subject_id, chapter_id, is_published } = req.body;
    if (!question || !answer || !subject_id) return res.status(400).json({ error: 'Question, answer, and subject required' });
    const result = db.prepare('INSERT INTO flashcards (question, answer, subject_id, chapter_id, author_id, is_published) VALUES (?, ?, ?, ?, ?, ?)')
      .run(question, answer, subject_id, chapter_id || null, req.user.id, is_published ? 1 : 0);
    res.status(201).json({ id: result.lastInsertRowid, message: 'Flashcard created' });
  } catch (err) { res.status(500).json({ error: 'Server error' }); }
});

router.put('/:id', authenticateToken, (req, res) => {
  try {
    const existing = db.prepare('SELECT * FROM flashcards WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Flashcard not found' });
    if (existing.author_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Not authorized' });
    const { question, answer, subject_id, chapter_id, is_published } = req.body;
    db.prepare('UPDATE flashcards SET question = COALESCE(?, question), answer = COALESCE(?, answer), subject_id = COALESCE(?, subject_id), chapter_id = ?, is_published = COALESCE(?, is_published) WHERE id = ?')
      .run(question || null, answer || null, subject_id || null, chapter_id !== undefined ? chapter_id : null, is_published !== undefined ? (is_published ? 1 : 0) : null, req.params.id);
    res.json({ message: 'Flashcard updated' });
  } catch (err) { res.status(500).json({ error: 'Server error' }); }
});

router.delete('/:id', authenticateToken, (req, res) => {
  try {
    const existing = db.prepare('SELECT * FROM flashcards WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Flashcard not found' });
    if (existing.author_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Not authorized' });
    db.prepare('DELETE FROM flashcards WHERE id = ?').run(req.params.id);
    res.json({ message: 'Flashcard deleted' });
  } catch (err) { res.status(500).json({ error: 'Server error' }); }
});

module.exports = router;
