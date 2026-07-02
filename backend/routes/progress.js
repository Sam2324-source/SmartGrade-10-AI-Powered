const express = require('express');
const { dbRun, dbGet, dbAll } = require('../database');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

router.get('/', authenticateToken, (req, res) => {
  res.json(dbAll('SELECT * FROM progress WHERE user_id = ?', [req.user.id]));
});

router.get('/subject/:subjectId', authenticateToken, (req, res) => {
  const chapters = dbAll('SELECT id FROM chapters WHERE subject_id = ?', [req.params.subjectId]);
  const ids = chapters.map(c => c.id);
  if (ids.length === 0) return res.json([]);
  const placeholders = ids.map(() => '?').join(',');
  res.json(dbAll(`SELECT * FROM progress WHERE user_id = ? AND chapter_id IN (${placeholders})`, [req.user.id, ...ids]));
});

router.put('/chapter/:chapterId', authenticateToken, (req, res) => {
  const { progress: p, completed: raw } = req.body;
  const completed = raw === undefined || raw === null ? null : (raw ? 1 : 0);
  const existing = dbGet('SELECT * FROM progress WHERE user_id = ? AND chapter_id = ?', [req.user.id, req.params.chapterId]);
  if (existing) {
    dbRun('UPDATE progress SET progress = ?, completed = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND chapter_id = ?', [p ?? existing.progress, completed ?? existing.completed, req.user.id, req.params.chapterId]);
  } else {
    dbRun('INSERT INTO progress (user_id, chapter_id, progress, completed) VALUES (?, ?, ?, ?)', [req.user.id, req.params.chapterId, p ?? 100, completed ?? 1]);
  }
  const user = dbGet('SELECT * FROM users WHERE id = ?', [req.user.id]);
  const xpGain = completed ? 50 : 10;
  let newXp = (user.xp || 0) + xpGain;
  let newLevel = user.level || 1;
  let remXp = newXp;
  const reqXp = newLevel * 100;
  if (remXp >= reqXp) { newLevel += Math.floor(remXp / reqXp); remXp = remXp % reqXp; }
  dbRun('UPDATE users SET xp = ?, level = ?, points = COALESCE(points, 0) + ?, streak = COALESCE(streak, 0) + 1 WHERE id = ?', [remXp, newLevel, xpGain, req.user.id]);
  dbRun('INSERT INTO activity_log (user_id, action, data) VALUES (?, ?, ?)', [req.user.id, completed ? 'chapter_completed' : 'chapter_progress', JSON.stringify({ chapter_id: parseInt(req.params.chapterId), progress: p ?? 100 })]);
  checkAchievements(req.user.id);
  res.json({ success: true, xp: remXp, level: newLevel });
});

router.get('/stats', authenticateToken, (req, res) => {
  const user = dbGet('SELECT xp, level, points, streak, study_time FROM users WHERE id = ?', [req.user.id]);
  const totalChapters = dbGet('SELECT COUNT(*) as count FROM chapters');
  const completedChapters = dbGet('SELECT COUNT(*) as count FROM progress WHERE user_id = ? AND completed = 1', [req.user.id]);
  const quizStats = dbGet('SELECT COUNT(*) as count, COALESCE(AVG(percentage), 0) as avg FROM quiz_attempts WHERE user_id = ?', [req.user.id]);
  const testStats = dbGet('SELECT COUNT(*) as count, COALESCE(AVG(percentage), 0) as avg FROM test_attempts WHERE user_id = ?', [req.user.id]);
  const achievements = dbGet('SELECT COUNT(*) as count FROM achievements WHERE user_id = ?', [req.user.id]);
  const subjects = dbAll('SELECT * FROM subjects');

  const subjectProgress = subjects.map(sub => {
    const chapters = dbAll('SELECT id FROM chapters WHERE subject_id = ?', [sub.id]);
    const ids = chapters.map(c => c.id);
    if (ids.length === 0) return { ...sub, progress: 0, completed: 0, total: 0 };
    const ph = ids.map(() => '?').join(',');
    const completed = dbGet(`SELECT COUNT(*) as count FROM progress WHERE user_id = ? AND chapter_id IN (${ph}) AND completed = 1`, [req.user.id, ...ids]);
    const sum = dbGet(`SELECT COALESCE(SUM(progress), 0) as s FROM progress WHERE user_id = ? AND chapter_id IN (${ph})`, [req.user.id, ...ids]);
    return { ...sub, progress: Math.round((sum?.s || 0) / (ids.length || 1)), completed: completed?.count || 0, total: ids.length };
  });

  res.json({
    user: { xp: user?.xp || 0, level: user?.level || 1, points: user?.points || 0, streak: user?.streak || 0, studyTime: user?.study_time || 0 },
    totalChapters: totalChapters?.count || 0, completedChapters: completedChapters?.count || 0,
    overallProgress: (totalChapters?.count || 0) > 0 ? Math.round(((completedChapters?.count || 0) / (totalChapters?.count || 1)) * 100) : 0,
    quizzesTaken: quizStats?.count || 0, avgQuizScore: Math.round(quizStats?.avg || 0),
    testsTaken: testStats?.count || 0, avgTestScore: Math.round(testStats?.avg || 0),
    achievements: achievements?.count || 0, subjectProgress
  });
});

router.get('/schedule', authenticateToken, (req, res) => {
  res.json(dbAll('SELECT * FROM schedule_items WHERE user_id = ? ORDER BY day_of_week, time', [req.user.id]));
});

router.put('/schedule/:id/toggle', authenticateToken, (req, res) => {
  const item = dbGet('SELECT * FROM schedule_items WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
  if (!item) return res.status(404).json({ error: 'Not found' });
  const newVal = item.completed ? 0 : 1;
  dbRun('UPDATE schedule_items SET completed = ? WHERE id = ?', [newVal, req.params.id]);
  res.json({ success: true, completed: !!newVal });
});

router.post('/study-time', authenticateToken, (req, res) => {
  const { minutes } = req.body;
  dbRun('UPDATE users SET study_time = COALESCE(study_time, 0) + ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [minutes || 1, req.user.id]);
  dbRun('INSERT INTO activity_log (user_id, action, data) VALUES (?, ?, ?)', [req.user.id, 'study_time', JSON.stringify({ minutes: minutes || 1 })]);
  res.json({ success: true });
});

router.get('/leaderboard', authenticateToken, (req, res) => {
  const users = dbAll('SELECT id, name, points, level, streak FROM users ORDER BY points DESC LIMIT 50');
  const leaderboard = users.map((u, i) => {
    const count = dbGet('SELECT COUNT(DISTINCT s.id) as c FROM progress p JOIN chapters ch ON p.chapter_id = ch.id JOIN subjects s ON ch.subject_id = s.id WHERE p.user_id = ? AND p.completed = 1', [u.id]);
    return { rank: i + 1, ...u, subjects: count?.c || 0 };
  });
  res.json(leaderboard);
});

router.get('/achievements', authenticateToken, (req, res) => {
  const unlocked = dbAll('SELECT * FROM achievements WHERE user_id = ? ORDER BY unlocked_at DESC', [req.user.id]);
  const allDefs = [
    { key: 'first_video', title: 'First Video Watched', description: 'Watch your first educational video', icon: '🎥', xpReward: 50 },
    { key: 'first_note', title: 'First Note Added', description: 'Add your first study note', icon: '📝', xpReward: 50 },
    { key: 'first_flashcard', title: 'First Flashcard', description: 'Create your first flashcard', icon: '🃏', xpReward: 50 },
    { key: 'first_quiz', title: 'First Quiz Taken', description: 'Complete your first quiz', icon: '📝', xpReward: 75 },
    { key: 'first_test', title: 'First Test Completed', description: 'Complete your first test', icon: '📋', xpReward: 100 },
    { key: 'streak_7', title: '7-Day Streak', description: 'Study for 7 consecutive days', icon: '🔥', xpReward: 100 },
    { key: 'master_science', title: 'Science Master', description: 'Complete all Science chapters', icon: '🔬', xpReward: 200 },
    { key: 'master_maths', title: 'Maths Master', description: 'Complete all Maths chapters', icon: '➗', xpReward: 200 },
    { key: 'master_social', title: 'Social Master', description: 'Complete all Social chapters', icon: '🌍', xpReward: 200 },
    { key: 'master_english', title: 'English Master', description: 'Complete all English chapters', icon: '📖', xpReward: 200 },
    { key: 'quiz_master', title: 'Quiz Champion', description: 'Score 100% on any quiz', icon: '🏆', xpReward: 150 },
    { key: 'test_master', title: 'Test Champion', description: 'Score 100% on any test', icon: '🎯', xpReward: 200 }
  ];
  const unlockedKeys = unlocked.map(a => a.achievement_key);
  res.json(allDefs.map(a => ({ ...a, unlocked: unlockedKeys.includes(a.key), unlockedAt: unlocked.find(ua => ua.achievement_key === a.key)?.unlocked_at || null })));
});

router.get('/activity', authenticateToken, (req, res) => {
  const log = dbAll('SELECT * FROM activity_log WHERE user_id = ? ORDER BY created_at DESC LIMIT 100', [req.user.id]);
  res.json(log.map(l => ({ ...l, data: (() => { try { return JSON.parse(l.data); } catch(e) { return {}; } })() })));
});

function checkAchievements(userId) {
  const user = dbGet('SELECT * FROM users WHERE id = ?', [userId]);
  if (!user) return;
  const unlocked = dbAll('SELECT achievement_key FROM achievements WHERE user_id = ?', [userId]).map(a => a.achievement_key);
  const checks = [
    { key: 'first_video', check: () => (dbGet('SELECT COUNT(*) as c FROM activity_log WHERE user_id = ? AND action = ?', [userId, 'video_watched'])?.c || 0) > 0 },
    { key: 'first_note', check: () => (dbGet('SELECT COUNT(*) as c FROM notes WHERE user_id = ?', [userId])?.c || 0) > 0 },
    { key: 'first_flashcard', check: () => (dbGet('SELECT COUNT(*) as c FROM flashcards WHERE user_id = ?', [userId])?.c || 0) > 0 },
    { key: 'first_quiz', check: () => (dbGet('SELECT COUNT(*) as c FROM quiz_attempts WHERE user_id = ?', [userId])?.c || 0) > 0 },
    { key: 'first_test', check: () => (dbGet('SELECT COUNT(*) as c FROM test_attempts WHERE user_id = ?', [userId])?.c || 0) > 0 },
    { key: 'streak_7', check: () => (user.streak || 0) >= 7 },
    { key: 'master_science', check: () => { const sub = dbGet('SELECT id FROM subjects WHERE slug = ?', ['science']); if (!sub) return false; const ch = dbGet('SELECT COUNT(*) as c FROM chapters WHERE subject_id = ?', [sub.id]); const done = dbGet('SELECT COUNT(*) as c FROM progress p JOIN chapters ch ON p.chapter_id = ch.id WHERE ch.subject_id = ? AND p.user_id = ? AND p.completed = 1', [sub.id, userId]); return (done?.c || 0) >= (ch?.c || 0); } },
    { key: 'master_maths', check: () => { const sub = dbGet('SELECT id FROM subjects WHERE slug = ?', ['maths']); if (!sub) return false; const ch = dbGet('SELECT COUNT(*) as c FROM chapters WHERE subject_id = ?', [sub.id]); const done = dbGet('SELECT COUNT(*) as c FROM progress p JOIN chapters ch ON p.chapter_id = ch.id WHERE ch.subject_id = ? AND p.user_id = ? AND p.completed = 1', [sub.id, userId]); return (done?.c || 0) >= (ch?.c || 0); } },
    { key: 'master_social', check: () => { const sub = dbGet('SELECT id FROM subjects WHERE slug = ?', ['social']); if (!sub) return false; const ch = dbGet('SELECT COUNT(*) as c FROM chapters WHERE subject_id = ?', [sub.id]); const done = dbGet('SELECT COUNT(*) as c FROM progress p JOIN chapters ch ON p.chapter_id = ch.id WHERE ch.subject_id = ? AND p.user_id = ? AND p.completed = 1', [sub.id, userId]); return (done?.c || 0) >= (ch?.c || 0); } },
    { key: 'master_english', check: () => { const sub = dbGet('SELECT id FROM subjects WHERE slug = ?', ['english']); if (!sub) return false; const ch = dbGet('SELECT COUNT(*) as c FROM chapters WHERE subject_id = ?', [sub.id]); const done = dbGet('SELECT COUNT(*) as c FROM progress p JOIN chapters ch ON p.chapter_id = ch.id WHERE ch.subject_id = ? AND p.user_id = ? AND p.completed = 1', [sub.id, userId]); return (done?.c || 0) >= (ch?.c || 0); } },
    { key: 'quiz_master', check: () => (dbGet('SELECT COUNT(*) as c FROM quiz_attempts WHERE user_id = ? AND percentage = 100', [userId])?.c || 0) > 0 },
    { key: 'test_master', check: () => (dbGet('SELECT COUNT(*) as c FROM test_attempts WHERE user_id = ? AND percentage = 100', [userId])?.c || 0) > 0 }
  ];
  const defs = { first_video: { title:'First Video Watched', desc:'Watch your first educational video', icon:'🎥', xpReward:50 }, first_note:{ title:'First Note Added', desc:'Add your first study note', icon:'📝', xpReward:50 }, first_flashcard:{ title:'First Flashcard', desc:'Create your first flashcard', icon:'🃏', xpReward:50 }, first_quiz:{ title:'First Quiz Taken', desc:'Complete your first quiz', icon:'📝', xpReward:75 }, first_test:{ title:'First Test Completed', desc:'Complete your first test', icon:'📋', xpReward:100 }, streak_7:{ title:'7-Day Streak', desc:'Study for 7 consecutive days', icon:'🔥', xpReward:100 }, master_science:{ title:'Science Master', desc:'Complete all Science chapters', icon:'🔬', xpReward:200 }, master_maths:{ title:'Maths Master', desc:'Complete all Maths chapters', icon:'➗', xpReward:200 }, master_social:{ title:'Social Master', desc:'Complete all Social chapters', icon:'🌍', xpReward:200 }, master_english:{ title:'English Master', desc:'Complete all English chapters', icon:'📖', xpReward:200 }, quiz_master:{ title:'Quiz Champion', desc:'Score 100% on any quiz', icon:'🏆', xpReward:150 }, test_master:{ title:'Test Champion', desc:'Score 100% on any test', icon:'🎯', xpReward:200 } };
  checks.forEach(({ key, check }) => {
    if (!unlocked.includes(key) && check()) {
      const d = defs[key];
      if (d) {
        dbRun('INSERT OR IGNORE INTO achievements (user_id, achievement_key, title, description, icon, xp_reward) VALUES (?, ?, ?, ?, ?, ?)', [userId, key, d.title, d.desc, d.icon, d.xpReward]);
        dbRun('UPDATE users SET xp = COALESCE(xp, 0) + ?, points = COALESCE(points, 0) + ? WHERE id = ?', [d.xpReward, d.xpReward, userId]);
      }
    }
  });
}

module.exports = router;
