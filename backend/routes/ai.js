const express = require('express');
const { dbRun, dbGet, dbAll } = require('../database');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

router.post('/generate-flashcards', authenticateToken, (req, res) => {
  const { subject_id, chapter_id, source_text } = req.body;
  if (!subject_id || !source_text) return res.status(400).json({ error: 'Subject and source text required' });
  const sentences = source_text.split(/[.!?]+/).filter(s => s.trim().length > 20);
  const flashcards = [];
  for (let i = 0; i < Math.min(sentences.length, 10); i++) {
    const s = sentences[i].trim();
    const words = s.split(' ');
    if (words.length < 4) continue;
    const ki = Math.floor(Math.random() * words.length);
    const kw = words[ki].replace(/[^a-zA-Z0-9]/g, '');
    if (kw.length < 3) continue;
    flashcards.push({ question: s.replace(words[ki], '________').trim(), answer: kw });
  }
  if (flashcards.length === 0) {
    const chunks = source_text.match(/.{1,100}/g) || [];
    chunks.slice(0, 5).forEach(chunk => { const c = chunk.trim(); if (c.length > 20) flashcards.push({ question: `What does this refer to?\n"${c.substring(0, 80)}..."`, answer: 'Review the source material' }); });
  }
  dbRun('INSERT INTO ai_content_queue (subject_id, chapter_id, source_type, content_type, content, status, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)', [subject_id, chapter_id || null, 'notes', 'flashcards', JSON.stringify(flashcards), 'pending', req.user.id]);
  res.json({ flashcards, count: flashcards.length, status: 'pending' });
});

router.post('/generate-quiz', authenticateToken, (req, res) => {
  const { subject_id, chapter_id, flashcard_ids } = req.body;
  let flashcards;
  if (flashcard_ids && flashcard_ids.length > 0) {
    const ph = flashcard_ids.map(() => '?').join(',');
    flashcards = dbAll(`SELECT * FROM flashcards WHERE id IN (${ph}) AND is_published = 1`, flashcard_ids);
  } else if (chapter_id) {
    flashcards = dbAll('SELECT * FROM flashcards WHERE subject_id = ? AND chapter_id = ? AND is_published = 1', [subject_id, chapter_id]);
  } else {
    flashcards = dbAll('SELECT * FROM flashcards WHERE subject_id = ? AND is_published = 1', [subject_id]);
  }
  if (flashcards.length < 4) return res.status(400).json({ error: 'Need at least 4 flashcards' });
  const shuffled = [...flashcards].sort(() => 0.5 - Math.random());
  const mcqs = shuffled.map((card, idx) => {
    const others = flashcards.filter(f => f.id !== card.id).sort(() => 0.5 - Math.random()).slice(0, 3);
    const options = [card.answer, ...others.map(f => f.answer)].sort(() => 0.5 - Math.random());
    return { id: idx + 1, question: card.question, options, answer: card.answer };
  });
  res.json({ quiz: mcqs, count: mcqs.length });
});

router.post('/generate-test', authenticateToken, (req, res) => {
  const { subject_id, chapter_id, question_count, time_limit } = req.body;
  const flashcards = chapter_id
    ? dbAll('SELECT * FROM flashcards WHERE subject_id = ? AND chapter_id = ? AND is_published = 1', [subject_id, chapter_id])
    : dbAll('SELECT * FROM flashcards WHERE subject_id = ? AND is_published = 1', [subject_id]);
  const count = Math.min(question_count || 10, flashcards.length);
  if (count < 4) return res.status(400).json({ error: 'Need at least 4 flashcards' });
  const selected = [...flashcards].sort(() => 0.5 - Math.random()).slice(0, count);
  const questions = selected.map((card, idx) => {
    const others = flashcards.filter(f => f.id !== card.id).sort(() => 0.5 - Math.random()).slice(0, 3);
    const options = [card.answer, ...others.map(f => f.answer)].sort(() => 0.5 - Math.random());
    return { id: idx + 1, question: card.question, options, answer: card.answer };
  });
  dbRun('INSERT INTO ai_content_queue (subject_id, chapter_id, source_type, content_type, content, status, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)', [subject_id, chapter_id || null, 'flashcards', 'test', JSON.stringify({ title: 'AI Generated Test', questions, time_limit: time_limit || 30 }), 'pending', req.user.id]);
  res.json({ test: questions, count: questions.length });
});

router.post('/generate-summary', authenticateToken, (req, res) => {
  const { subject_id, chapter_id } = req.body;
  if (!subject_id) return res.status(400).json({ error: 'Subject required' });
  const chapter = chapter_id ? dbGet('SELECT * FROM chapters WHERE id = ?', [chapter_id]) : null;
  const notes = chapter_id
    ? dbAll('SELECT * FROM notes WHERE subject_id = ? AND chapter_id = ? AND is_published = 1', [subject_id, chapter_id])
    : dbAll('SELECT * FROM notes WHERE subject_id = ? AND is_published = 1', [subject_id]);
  let summary = `# ${chapter ? `Chapter ${chapter.number}: ${chapter.name}` : 'Subject Summary'}\n\n`;
  if (notes.length > 0) {
    notes.forEach(note => {
      summary += `## ${note.title}\n\n`;
      (note.content || '').split('\n').filter(l => l.trim()).slice(0, 5).forEach(line => { summary += `- ${line.trim()}\n`; });
      summary += '\n';
    });
  } else { summary += 'No notes available.\n'; }
  summary += `\n*Generated from ${notes.length} notes*`;
  dbRun('INSERT INTO ai_content_queue (subject_id, chapter_id, source_type, content_type, content, status, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)', [subject_id, chapter_id || null, 'notes', 'summary', JSON.stringify({ summary }), 'pending', req.user.id]);
  res.json({ summary, notesCount: notes.length });
});

router.post('/generate-questions', authenticateToken, (req, res) => {
  const { subject_id, chapter_id } = req.body;
  const notes = chapter_id
    ? dbAll('SELECT * FROM notes WHERE subject_id = ? AND chapter_id = ? AND is_published = 1', [subject_id, chapter_id])
    : dbAll('SELECT * FROM notes WHERE subject_id = ? AND is_published = 1', [subject_id]);
  const fcs = chapter_id
    ? dbAll('SELECT * FROM flashcards WHERE subject_id = ? AND chapter_id = ? AND is_published = 1', [subject_id, chapter_id])
    : dbAll('SELECT * FROM flashcards WHERE subject_id = ? AND is_published = 1', [subject_id]);
  const questions = [];
  fcs.slice(0, 5).forEach(fc => questions.push({ type: 'short_answer', question: `Explain: ${fc.question}`, answer: fc.answer }));
  notes.slice(0, 5).forEach(note => {
    (note.content || '').split('\n').filter(l => l.trim().length > 30).slice(0, 3).forEach(line => {
      questions.push({ type: 'explain', question: `Explain: "${line.trim().substring(0, 100)}..."`, answer: 'Refer to your notes' });
    });
  });
  if (questions.length === 0) questions.push({ type: 'general', question: 'What are the key concepts covered?', answer: 'Review chapter notes and flashcards' });
  res.json({ questions: questions.slice(0, 10), count: Math.min(questions.length, 10) });
});

router.post('/chat', authenticateToken, (req, res) => {
  const { message, subject } = req.body;
  const ctx = subject && subject !== 'general' ? `The student is studying ${subject} for Class 10 CBSE.` : 'The student is studying Class 10 CBSE curriculum.';
  res.json({ systemPrompt: `You are an AI study assistant. ${ctx} Give clear, structured explanations. Use examples. Be encouraging.`, subjectContext: ctx });
});

router.post('/save-api-key', authenticateToken, (req, res) => {
  res.json({ success: true });
});

router.get('/queue', authenticateToken, (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  const { status } = req.query;
  let sql = 'SELECT q.*, s.name as subject_name FROM ai_content_queue q LEFT JOIN subjects s ON q.subject_id = s.id';
  const params = [];
  if (status && status !== 'all') { sql += ' WHERE q.status = ?'; params.push(status); }
  sql += ' ORDER BY q.created_at DESC';
  const queue = dbAll(sql, params);
  queue.forEach(q => { try { q.content = JSON.parse(q.content || '[]'); } catch(e) { q.content = []; } });
  res.json(queue);
});

router.put('/queue/:id', authenticateToken, (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  const { status } = req.body;
  if (!['approved', 'rejected'].includes(status)) return res.status(400).json({ error: 'Status must be approved or rejected' });
  const item = dbGet('SELECT * FROM ai_content_queue WHERE id = ?', [req.params.id]);
  if (!item) return res.status(404).json({ error: 'Not found' });
  dbRun('UPDATE ai_content_queue SET status = ? WHERE id = ?', [status, req.params.id]);

  if (status === 'approved') {
    let content;
    try { content = JSON.parse(item.content); } catch(e) { content = []; }
    const uid = item.created_by;
    if (item.content_type === 'flashcards' && Array.isArray(content)) {
      const ins = dbRun;
      content.forEach(fc => { ins('INSERT INTO flashcards (question, answer, subject_id, chapter_id, user_id, is_published, is_ai_generated) VALUES (?, ?, ?, ?, ?, 1, 1)', [fc.question, fc.answer, item.subject_id, item.chapter_id, uid]); });
    } else if (item.content_type === 'test' && content.questions) {
      dbRun('INSERT INTO tests (title, subject_id, chapter_id, user_id, questions, question_count, time_limit, is_published, is_ai_generated) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1)', [content.title || 'AI Generated Test', item.subject_id, item.chapter_id, uid, JSON.stringify(content.questions), content.questions.length, content.time_limit || 30]);
    } else if (item.content_type === 'summary' && content.summary) {
      dbRun('INSERT INTO notes (title, content, subject_id, chapter_id, user_id, is_published, is_ai_generated) VALUES (?, ?, ?, ?, ?, 1, 1)', ['AI Generated Summary', content.summary, item.subject_id, item.chapter_id, uid]);
    }
  }
  res.json({ success: true, status });
});

router.delete('/queue/:id', authenticateToken, (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  const item = dbGet('SELECT * FROM ai_content_queue WHERE id = ?', [req.params.id]);
  if (!item) return res.status(404).json({ error: 'Not found' });
  dbRun('DELETE FROM ai_content_queue WHERE id = ?', [req.params.id]);
  res.json({ success: true });
});

module.exports = router;
