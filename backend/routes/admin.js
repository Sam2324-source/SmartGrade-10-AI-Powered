const express = require('express');
const { dbRun, dbGet, dbAll, getDb } = require('../database');
const db = getDb();
const { authenticateToken, requireAdmin } = require('../middleware/auth');

const router = express.Router();

router.get('/dashboard', authenticateToken, requireAdmin, (req, res) => {
  try {
    const totalStudents = db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'student'").get().count;
    const totalContent = db.prepare("SELECT (SELECT COUNT(*) FROM notes) + (SELECT COUNT(*) FROM videos) + (SELECT COUNT(*) FROM documents) + (SELECT COUNT(*) FROM flashcards) as count").get().count;
    const totalQuizzes = db.prepare('SELECT COUNT(*) as count FROM quizzes').get().count;
    const totalTests = db.prepare('SELECT COUNT(*) as count FROM tests').get().count;
    const pendingAI = db.prepare("SELECT COUNT(*) as count FROM ai_generated_content WHERE status = 'draft'").get().count;
    const publishedContent = db.prepare("SELECT (SELECT COUNT(*) FROM notes WHERE is_published = 1) + (SELECT COUNT(*) FROM videos WHERE is_published = 1) + (SELECT COUNT(*) FROM documents WHERE is_published = 1) + (SELECT COUNT(*) FROM flashcards WHERE is_published = 1) as count").get().count;
    const recentActivity = db.prepare('SELECT a.*, u.name as user_name FROM activity_log a JOIN users u ON a.user_id = u.id ORDER BY a.created_at DESC LIMIT 20').all();
    const subjects = db.prepare('SELECT * FROM subjects ORDER BY order_num').all();
    const subjectStats = subjects.map(s => {
      const chapters = db.prepare('SELECT COUNT(*) as count FROM chapters WHERE subject_id = ?').get(s.id).count;
      const notes = db.prepare('SELECT COUNT(*) as count FROM notes WHERE subject_id = ?').get(s.id).count;
      const videos = db.prepare('SELECT COUNT(*) as count FROM videos WHERE subject_id = ?').get(s.id).count;
      const flashcards = db.prepare('SELECT COUNT(*) as count FROM flashcards WHERE subject_id = ?').get(s.id).count;
      const documents = db.prepare('SELECT COUNT(*) as count FROM documents WHERE subject_id = ?').get(s.id).count;
      return { ...s, chapters, notes, videos, flashcards, documents };
    });

    res.json({
      totalStudents, totalContent, totalQuizzes, totalTests,
      pendingAI, publishedContent, recentActivity, subjectStats
    });
  } catch (err) {
    console.error('Admin dashboard error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

router.get('/content', authenticateToken, requireAdmin, (req, res) => {
  try {
    const { subject_id, type } = req.query;
    let result = {};

    if (!type || type === 'notes') {
      result.notes = db.prepare('SELECT n.*, s.name as subject_name, c.name as chapter_name FROM notes n LEFT JOIN subjects s ON n.subject_id = s.id LEFT JOIN chapters c ON n.chapter_id = c.id' + (subject_id ? ' WHERE n.subject_id = ?' : '') + ' ORDER BY n.created_at DESC').all(subject_id || undefined);
    }
    if (!type || type === 'videos') {
      result.videos = db.prepare('SELECT v.*, s.name as subject_name, c.name as chapter_name FROM videos v LEFT JOIN subjects s ON v.subject_id = s.id LEFT JOIN chapters c ON v.chapter_id = c.id' + (subject_id ? ' WHERE v.subject_id = ?' : '') + ' ORDER BY v.created_at DESC').all(subject_id || undefined);
    }
    if (!type || type === 'flashcards') {
      result.flashcards = db.prepare('SELECT f.*, s.name as subject_name, c.name as chapter_name FROM flashcards f LEFT JOIN subjects s ON f.subject_id = s.id LEFT JOIN chapters c ON f.chapter_id = c.id' + (subject_id ? ' WHERE f.subject_id = ?' : '') + ' ORDER BY f.created_at DESC').all(subject_id || undefined);
    }
    if (!type || type === 'documents') {
      result.documents = db.prepare('SELECT d.*, s.name as subject_name, c.name as chapter_name FROM documents d LEFT JOIN subjects s ON d.subject_id = s.id LEFT JOIN chapters c ON d.chapter_id = c.id' + (subject_id ? ' WHERE d.subject_id = ?' : '') + ' ORDER BY d.created_at DESC').all(subject_id || undefined);
    }
    if (!type || type === 'quizzes') {
      result.quizzes = db.prepare('SELECT q.*, s.name as subject_name FROM quizzes q LEFT JOIN subjects s ON q.subject_id = s.id' + (subject_id ? ' WHERE q.subject_id = ?' : '') + ' ORDER BY q.created_at DESC').all(subject_id || undefined);
    }
    if (!type || type === 'tests') {
      result.tests = db.prepare('SELECT t.*, s.name as subject_name FROM tests t LEFT JOIN subjects s ON t.subject_id = s.id' + (subject_id ? ' WHERE t.subject_id = ?' : '') + ' ORDER BY t.created_at DESC').all(subject_id || undefined);
    }

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

router.put('/publish/:type/:id', authenticateToken, requireAdmin, (req, res) => {
  try {
    const { type, id } = req.params;
    const { is_published } = req.body;
    const allowedTypes = ['notes', 'videos', 'flashcards', 'documents', 'quizzes', 'tests'];
    if (!allowedTypes.includes(type)) return res.status(400).json({ error: 'Invalid content type' });

    const tableMap = { notes: 'notes', videos: 'videos', flashcards: 'flashcards', documents: 'documents', quizzes: 'quizzes', tests: 'tests' };
    const table = tableMap[type];
    db.prepare(`UPDATE ${table} SET is_published = ? WHERE id = ?`).run(is_published ? 1 : 0, id);

    if (is_published) {
      const content = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
      if (content) {
        db.prepare('INSERT INTO activity_log (user_id, action, details) VALUES (?, ?, ?)').run(req.user.id, 'publish', `${type}: ${content.title || content.question || 'content'}`);
      }
    }
    res.json({ message: `Content ${is_published ? 'published' : 'unpublished'}` });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

router.get('/students', authenticateToken, requireAdmin, (req, res) => {
  try {
    const students = db.prepare("SELECT id, name, email, class, xp, level, points_earned, day_streak, study_time, overall_progress, created_at FROM users WHERE role = 'student' ORDER BY points_earned DESC").all();
    students.forEach(s => {
      const quizAttempts = db.prepare('SELECT COUNT(*) as count FROM quiz_attempts WHERE student_id = ?').get(s.id).count;
      const testAttempts = db.prepare('SELECT COUNT(*) as count FROM test_attempts WHERE student_id = ?').get(s.id).count;
      const chaptersCompleted = db.prepare('SELECT COUNT(*) as count FROM student_progress WHERE student_id = ? AND completed = 1').get(s.id).count;
      s.quiz_attempts = quizAttempts;
      s.test_attempts = testAttempts;
      s.chapters_completed = chaptersCompleted;
    });
    res.json(students);
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

router.get('/activity', authenticateToken, requireAdmin, (req, res) => {
  try {
    const activity = db.prepare('SELECT a.*, u.name as user_name FROM activity_log a JOIN users u ON a.user_id = u.id ORDER BY a.created_at DESC LIMIT 100').all();
    res.json(activity);
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
