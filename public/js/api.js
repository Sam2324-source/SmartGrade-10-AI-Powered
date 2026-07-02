const API_BASE = '/api';

function getToken() {
  return localStorage.getItem('token');
}

function getUser() {
  const u = localStorage.getItem('user');
  return u ? JSON.parse(u) : null;
}

function isAdmin() {
  const u = getUser();
  return u && u.role === 'admin';
}

function isLoggedIn() {
  return !!getToken();
}

function logout() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  window.location.href = '/login.html';
}

async function apiRequest(method, endpoint, body = null) {
  const token = getToken();
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const options = { method, headers };
  if (body && method !== 'GET') options.body = JSON.stringify(body);

  try {
    const res = await fetch(`${API_BASE}${endpoint}`, options);
    const data = await res.json();

    if (!res.ok) {
      if (res.status === 401 && token) {
        logout();
        throw new Error('Session expired. Please login again.');
      }
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  } catch (err) {
    if (err.message.includes('Failed to fetch')) {
      throw new Error('Cannot connect to server. Please ensure the server is running.');
    }
    throw err;
  }
}

async function apiUpload(endpoint, formData) {
  const token = getToken();
  const headers = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;

  try {
    const res = await fetch(`${API_BASE}${endpoint}`, { method: 'POST', headers, body: formData });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Upload failed');
    return data;
  } catch (err) {
    if (err.message.includes('Failed to fetch')) {
      throw new Error('Cannot connect to server.');
    }
    throw err;
  }
}

// ===================== AUTH =====================
async function login(email, password) {
  const data = await apiRequest('POST', '/auth/login', { email, password });
  localStorage.setItem('token', data.token);
  localStorage.setItem('user', JSON.stringify(data.user));
  return data.user;
}

async function register(name, email, password, role = 'student') {
  const data = await apiRequest('POST', '/auth/register', { name, email, password, role });
  localStorage.setItem('token', data.token);
  localStorage.setItem('user', JSON.stringify(data.user));
  return data.user;
}

async function getProfile() {
  return apiRequest('GET', '/auth/me');
}

// ===================== SUBJECTS =====================
async function getSubjects() {
  return apiRequest('GET', '/subjects');
}

async function getSubject(slug) {
  return apiRequest('GET', `/subjects/slug/${slug}`);
}

async function getChapters(subjectId) {
  return apiRequest('GET', `/subjects/${subjectId}/chapters`);
}

// ===================== NOTES =====================
async function getNotes(subjectId, chapterId = null) {
  let ep = `/content/notes?subject_id=${subjectId}`;
  if (chapterId) ep += `&chapter_id=${chapterId}`;
  return apiRequest('GET', ep);
}

async function getNote(id) {
  return apiRequest('GET', `/content/notes/${id}`);
}

async function createNote(data) {
  return apiRequest('POST', '/content/notes', data);
}

async function updateNote(id, data) {
  return apiRequest('PUT', `/content/notes/${id}`, data);
}

async function deleteNote(id) {
  return apiRequest('DELETE', `/content/notes/${id}`);
}

// ===================== VIDEOS =====================
async function getVideos(subjectId, chapterId = null) {
  let ep = `/content/videos?subject_id=${subjectId}`;
  if (chapterId) ep += `&chapter_id=${chapterId}`;
  return apiRequest('GET', ep);
}

async function createVideo(data) {
  return apiRequest('POST', '/content/videos', data);
}

async function updateVideo(id, data) {
  return apiRequest('PUT', `/content/videos/${id}`, data);
}

async function deleteVideo(id) {
  return apiRequest('DELETE', `/content/videos/${id}`);
}

// ===================== FLASHCARDS =====================
async function getFlashcards(subjectId, chapterId = null) {
  let ep = `/content/flashcards?subject_id=${subjectId}`;
  if (chapterId) ep += `&chapter_id=${chapterId}`;
  return apiRequest('GET', ep);
}

async function createFlashcard(data) {
  return apiRequest('POST', '/content/flashcards', data);
}

async function updateFlashcard(id, data) {
  return apiRequest('PUT', `/content/flashcards/${id}`, data);
}

async function deleteFlashcard(id) {
  return apiRequest('DELETE', `/content/flashcards/${id}`);
}

// ===================== DOCUMENTS =====================
async function getDocuments(subjectId, chapterId = null) {
  let ep = `/content/documents?subject_id=${subjectId}`;
  if (chapterId) ep += `&chapter_id=${chapterId}`;
  return apiRequest('GET', ep);
}

async function uploadDocument(formData) {
  return apiUpload('/content/documents', formData);
}

async function deleteDocument(id) {
  return apiRequest('DELETE', `/content/documents/${id}`);
}

// ===================== QUIZZES =====================
async function getQuizzes(subjectId) {
  return apiRequest('GET', `/quizzes?subject_id=${subjectId}`);
}

async function getQuiz(id) {
  return apiRequest('GET', `/quizzes/${id}`);
}

async function createQuiz(data) {
  return apiRequest('POST', '/quizzes', data);
}

async function submitQuizAttempt(quizId, answers) {
  return apiRequest('POST', `/quizzes/${quizId}/attempt`, { answers });
}

async function getQuizAttempts() {
  return apiRequest('GET', '/quiz-attempts');
}

// ===================== TESTS =====================
async function getTests(subjectId) {
  return apiRequest('GET', `/tests?subject_id=${subjectId}`);
}

async function getTest(id) {
  return apiRequest('GET', `/tests/${id}`);
}

async function createTest(data) {
  return apiRequest('POST', '/tests', data);
}

async function submitTestAttempt(testId, answers, timeTaken) {
  return apiRequest('POST', `/tests/${testId}/attempt`, { answers, time_taken: timeTaken });
}

async function getTestAttempts() {
  return apiRequest('GET', '/test-attempts');
}

// ===================== PROGRESS =====================
async function getProgress() {
  return apiRequest('GET', '/progress');
}

async function getSubjectProgress(subjectId) {
  return apiRequest('GET', `/progress/subject/${subjectId}`);
}

async function updateChapterProgress(chapterId, progressVal, completed) {
  return apiRequest('PUT', `/progress/chapter/${chapterId}`, { progress: progressVal, completed });
}

async function getStats() {
  return apiRequest('GET', '/progress/stats');
}

async function updateStudyTime(minutes) {
  return apiRequest('POST', '/progress/study-time', { minutes });
}

async function getLeaderboard() {
  return apiRequest('GET', '/progress/leaderboard');
}

async function getAchievements() {
  return apiRequest('GET', '/progress/achievements');
}

// ===================== AI =====================
async function aiGenerateFlashcards(subjectId, chapterId, sourceText) {
  return apiRequest('POST', '/ai/generate-flashcards', { subject_id: subjectId, chapter_id: chapterId || null, source_text: sourceText });
}

async function aiGenerateQuiz(subjectId, chapterId, flashcardIds) {
  return apiRequest('POST', '/ai/generate-quiz', { subject_id: subjectId, chapter_id: chapterId || null, flashcard_ids: flashcardIds || [] });
}

async function aiGenerateTest(subjectId, chapterId, questionCount, timeLimit) {
  return apiRequest('POST', '/ai/generate-test', { subject_id: subjectId, chapter_id: chapterId || null, question_count: questionCount, time_limit: timeLimit });
}

async function aiGenerateSummary(subjectId, chapterId) {
  return apiRequest('POST', '/ai/generate-summary', { subject_id: subjectId, chapter_id: chapterId || null });
}

async function aiGenerateQuestions(subjectId, chapterId) {
  return apiRequest('POST', '/ai/generate-questions', { subject_id: subjectId, chapter_id: chapterId || null });
}

async function getAIQueue() {
  return apiRequest('GET', '/ai/queue');
}

async function updateAIQueueItem(id, status) {
  return apiRequest('PUT', `/ai/queue/${id}`, { status });
}

// ===================== ADMIN =====================
async function getAdminStats() {
  return apiRequest('GET', '/stats/admin');
}

async function getUsers() {
  return apiRequest('GET', '/stats/users');
}

async function updateUserRole(userId, role) {
  return apiRequest('PUT', `/stats/users/${userId}/role`, { role });
}

async function deleteUser(userId) {
  return apiRequest('DELETE', `/stats/users/${userId}`);
}

async function createSubject(data) {
  return apiRequest('POST', '/subjects', data);
}

async function createChapter(subjectId, data) {
  return apiRequest('POST', `/subjects/${subjectId}/chapters`, data);
}
