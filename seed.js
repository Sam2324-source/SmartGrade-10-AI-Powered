const bcrypt = require('bcryptjs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const { dbRun, dbGet, dbAll, dbExec, getDb, initializeDatabase } = require('./database');

async function seed() {
  console.log('🌱 Seeding SmartGrade 10 Database...\n');

  initializeDatabase();
  const db = getDb();

  const existingUsers = dbGet('SELECT COUNT(*) as c FROM users');
  if (existingUsers && existingUsers.c > 0) {
    console.log('  Database already has data. Re-seeding...');
    const tables = ['activity_log', 'achievements', 'test_attempts', 'quiz_attempts', 'progress',
      'ai_content_queue', 'tests', 'quizzes', 'flashcards', 'documents', 'videos', 'notes',
      'chapters', 'subjects', 'users'];
    tables.forEach(t => {
      db.run(`DELETE FROM ${t}`);
    });
    db.run('DELETE FROM sqlite_sequence');
  }

  // Create Users
  const adminPassword = await bcrypt.hash('admin123', 10);
  const studentPassword = await bcrypt.hash('student123', 10);

  const users = [
    ['Admin', 'admin@smartgrade.com', adminPassword, 'admin', 500, 5, 2500],
    ['Samir', 'student@smartgrade.com', studentPassword, 'student', 0, 1, 0],
    ['Rahul', 'rahul@example.com', studentPassword, 'student', 500, 3, 1500],
    ['Priya', 'priya@example.com', studentPassword, 'student', 400, 2, 1200],
    ['Amit', 'amit@example.com', studentPassword, 'student', 300, 2, 900],
  ];
  users.forEach(u => {
    dbRun('INSERT INTO users (name, email, password, role, xp, level, points) VALUES (?, ?, ?, ?, ?, ?, ?)', u);
  });

  // Create Subjects
  const subjects = [
    { name: 'Science', slug: 'science', icon: 'fa-flask', color: 'green' },
    { name: 'Maths', slug: 'maths', icon: 'fa-square-root-alt', color: 'orange' },
    { name: 'Social Science', slug: 'social', icon: 'fa-globe-americas', color: 'purple' },
    { name: 'English', slug: 'english', icon: 'fa-book-open', color: 'pink' }
  ];

  subjects.forEach((s, i) => {
    dbRun('INSERT INTO subjects (name, slug, icon, color) VALUES (?, ?, ?, ?)',
      [s.name, s.slug, s.icon, s.color]);
  });

  // Create Chapters for each subject
  const chaptersBySubject = {
    1: [
      'Chemical Reactions and Equations', 'Acids, Bases and Salts', 'Metals and Non-metals',
      'Carbon and its Compounds', 'Periodic Classification of Elements', 'Life Processes',
      'Control and Coordination', 'How do Organisms Reproduce?', 'Heredity and Evolution',
      'Light - Reflection and Refraction', 'Human Eye and Colourful World', 'Electricity',
      'Magnetic Effects of Electric Current', 'Sources of Energy', 'Our Environment',
      'Management of Natural Resources'
    ],
    2: [
      'Real Numbers', 'Polynomials', 'Pair of Linear Equations in Two Variables',
      'Quadratic Equations', 'Arithmetic Progressions', 'Triangles',
      'Coordinate Geometry', 'Introduction to Trigonometry', 'Some Applications of Trigonometry',
      'Circles', 'Constructions', 'Areas Related to Circles',
      'Surface Areas and Volumes', 'Statistics', 'Probability'
    ],
    3: [
      'The Rise of Nationalism in Europe', 'Nationalism in India', 'The Making of a Global World',
      'The Age of Industrialisation', 'Work, Life and Leisure', 'Print Culture and the Modern World',
      'Novels, Society and History', 'Resources and Development', 'Forest and Wildlife Resources',
      'Water Resources', 'Agriculture', 'Minerals and Energy Resources',
      'Manufacturing Industries', 'National Economy'
    ],
    4: [
      'A Letter to God', 'Nelson Mandela: Long Walk to Freedom', 'Two Stories about Flying',
      'From the Diary of Anne Frank', 'The Hundred Dresses - I', 'The Hundred Dresses - II',
      'Glimpses of India', 'Mijbil the Otter', 'Madam Rides the Bus',
      'The Sermon at Benares', 'The Proposal', 'Poems',
      'Grammar', 'Writing Skills'
    ]
  };

  let chapterIdCounter = 0;

  Object.entries(chaptersBySubject).forEach(([subjectId, chapters]) => {
    chapters.forEach((name, idx) => {
      chapterIdCounter++;
      dbRun('INSERT INTO chapters (subject_id, number, name) VALUES (?, ?, ?)',
        [parseInt(subjectId), idx + 1, name]);
    });
  });

  // Create sample content
  // Science Chapter 1 notes
  dbRun('INSERT INTO notes (title, content, subject_id, chapter_id, user_id, is_published) VALUES (?, ?, ?, ?, ?, ?)',
    ['Chemical Reactions Overview',
    'A chemical reaction is a process where substances (reactants) transform into new substances (products).\nKey points:\n- Reactants: Starting substances\n- Products: Substances formed\n- Law of Conservation of Mass: Mass is neither created nor destroyed\n- Types: Combination, Decomposition, Displacement, Double Displacement, Redox\n- Key indicators: Color change, gas evolution, temperature change, precipitate formation',
    1, 1, 1, 1]);

  // Sample flashcards — chapter_id references the global auto-increment ID
  // Science: ch1=1(Chem Rxns), ch10=10(Light), ch12=12(Electricity), ch13=13(Magnetic Effects)
  // Maths:   ch6=22(Triangles), ch7=23(Coord Geom), ch8=24(Trigonometry), ch12=28(Area Circles)
  // Social:  ch2=33(Nationalism in India)
  // English: ch1=46(A Letter to God)
  const sampleFlashcards = [
    { question: 'What is the chemical formula of water?', answer: 'H2O', subj: 1, ch: 1 },
    { question: 'What is Ohm\'s Law?', answer: 'V = IR (Voltage = Current × Resistance)', subj: 1, ch: 12 },
    { question: 'What is the law of reflection?', answer: 'Angle of incidence = Angle of reflection', subj: 1, ch: 10 },
    { question: 'What is the Pythagorean Theorem?', answer: 'a² + b² = c²', subj: 2, ch: 22 },
    { question: 'What is the distance formula?', answer: '√[(x₂−x₁)² + (y₂−y₁)²]', subj: 2, ch: 23 },
    { question: 'What is sin²θ + cos²θ?', answer: '1', subj: 2, ch: 24 },
    { question: 'What is the formula for the area of a circle?', answer: 'πr²', subj: 2, ch: 28 },
    { question: 'When did India gain independence?', answer: '1947', subj: 3, ch: 33 },
    { question: 'Who wrote "A Letter to God"?', answer: 'G.L. Fuentes', subj: 4, ch: 46 },
    { question: 'What is a combination reaction?', answer: 'Two or more reactants combine to form a single product (A + B → AB)', subj: 1, ch: 1 },
  ];

  sampleFlashcards.forEach(fc => {
    dbRun('INSERT INTO flashcards (question, answer, subject_id, chapter_id, user_id, is_published) VALUES (?, ?, ?, ?, ?, ?)',
      [fc.question, fc.answer, fc.subj, fc.ch, 1, 1]);
  });

  // More notes
  dbRun('INSERT INTO notes (title, content, subject_id, chapter_id, user_id, is_published) VALUES (?, ?, ?, ?, ?, ?)',
    ['Electricity Fundamentals',
    'Electricity is the flow of electric charge through a conductor.\n\nKey Concepts:\n- Electric Current (I): Flow of charge, measured in Amperes (A)\n- Potential Difference (V): Work done per unit charge, measured in Volts (V)\n- Resistance (R): Opposition to current flow, measured in Ohms (Ω)\n- Ohm\'s Law: V = IR\n- Series: R_eq = R₁ + R₂ + R₃\n- Parallel: 1/R_eq = 1/R₁ + 1/R₂ + 1/R₃\n- Power: P = VI = I²R = V²/R',
    1, 12, 1, 1]);

  dbRun('INSERT INTO notes (title, content, subject_id, chapter_id, user_id, is_published) VALUES (?, ?, ?, ?, ?, ?)',
    ['Trigonometry Basics',
    'Trigonometry deals with relationships between sides and angles of triangles.\n\nKey Ratios:\n- sin θ = Opposite / Hypotenuse\n- cos θ = Adjacent / Hypotenuse\n- tan θ = Opposite / Adjacent\n\nImportant Identities:\n- sin²θ + cos²θ = 1\n- 1 + tan²θ = sec²θ\n- 1 + cot²θ = cosec²θ\n\nValues to Remember:\n- sin 0° = 0, sin 30° = 1/2, sin 45° = 1/√2, sin 60° = √3/2, sin 90° = 1',
    2, 24, 1, 1]);

  // Videos
  dbRun('INSERT INTO videos (title, url, description, subject_id, chapter_id, user_id, is_published) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ['Chemical Reactions Explained',
    'https://www.youtube.com/watch?v=example1',
    'An introduction to chemical reactions for Class 10 Science',
    1, 1, 1, 1]);

  dbRun('INSERT INTO videos (title, url, description, subject_id, chapter_id, user_id, is_published) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ['Ohm\'s Law and Circuits',
    'https://www.youtube.com/watch?v=example2',
    'Understanding Ohm\'s Law, series and parallel circuits',
    1, 12, 1, 1]);

  dbRun('INSERT INTO videos (title, url, description, subject_id, chapter_id, user_id, is_published) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ['Trigonometry Introduction',
    'https://www.youtube.com/watch?v=example3',
    'Basic trigonometric ratios and identities for Class 10',
    2, 24, 1, 1]);

  // Sample quizzes
  const quizQuestions = JSON.stringify([
    { id: 1, question: 'What is the chemical formula of water?', options: ['H2O', 'CO2', 'NaCl', 'HCl'], correct: 0 },
    { id: 2, question: 'What type of reaction is A + B → AB?', options: ['Decomposition', 'Combination', 'Displacement', 'Redox'], correct: 1 },
    { id: 3, question: 'What is the pH of a neutral solution?', options: ['0', '7', '14', '1'], correct: 1 },
  ]);
  dbRun('INSERT INTO quizzes (title, subject_id, chapter_id, user_id, questions, question_count, quiz_type, is_published) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ['Science Quiz - Chemical Reactions', 1, 1, 1, quizQuestions, 3, 'mcq', 1]);

  const mathsQuizQuestions = JSON.stringify([
    { id: 1, question: 'What is the value of sin 90°?', options: ['0', '1', '1/2', '√3/2'], correct: 1 },
    { id: 2, question: 'What is the formula for the area of a circle?', options: ['2πr', 'πr²', 'πd', '2πr²'], correct: 1 },
    { id: 3, question: 'What is the Pythagorean triplet?', options: ['(3,4,5)', '(2,3,4)', '(5,6,7)', '(1,2,3)'], correct: 0 },
  ]);
  dbRun('INSERT INTO quizzes (title, subject_id, chapter_id, user_id, questions, question_count, quiz_type, is_published) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ['Maths Quiz - Trigonometry & Geometry', 2, 24, 1, mathsQuizQuestions, 3, 'mcq', 1]);

  console.log('  ✅ Subjects added: 4');
  console.log(`  ✅ Chapters added: ${chapterIdCounter}`);
  console.log('  ✅ Users added: 5 (1 admin + 4 students)');
  console.log('  ✅ Sample content added: notes, flashcards, videos, quizzes');
  console.log('\n  📋 Sample Accounts:');
  console.log('     Admin:   admin@smartgrade.com / admin123');
  console.log('     Student: student@smartgrade.com / student123');
  console.log('     Rahul:   rahul@example.com        / student123');
  console.log('     Priya:   priya@example.com        / student123');
  console.log('     Amit:    amit@example.com         / student123');
  console.log('\n  ✅ Database seeded successfully!\n');
}

seed().catch(err => {
  console.error('Seed error:', err);
  process.exit(1);
});
