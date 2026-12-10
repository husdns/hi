-- نظام إدارة الطلاب والأقساط - المخطط الأساسي
PRAGMA foreign_keys = ON;

CREATE TABLE admins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  password_iter INTEGER NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('owner','admin')),
  created_at INTEGER NOT NULL,
  last_login_at INTEGER
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,              -- SHA-256 of the session token
  admin_id INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  user_agent TEXT
);
CREATE INDEX idx_sessions_admin ON sessions(admin_id);

CREATE TABLE login_attempts (
  ip TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX idx_login_attempts ON login_attempts(ip, at);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE subjects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  default_price INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE grades (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE students (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  grade_id INTEGER REFERENCES grades(id) ON DELETE SET NULL,
  total_cost INTEGER NOT NULL DEFAULT 0,
  discount INTEGER NOT NULL DEFAULT 0,
  final_cost INTEGER NOT NULL DEFAULT 0,
  installments_count INTEGER NOT NULL DEFAULT 1,
  first_amount INTEGER NOT NULL DEFAULT 0,
  first_due_date TEXT NOT NULL,          -- YYYY-MM-DD (local time zone)
  pay_weekday INTEGER NOT NULL DEFAULT 0, -- 0 = Sunday … 6 = Saturday
  due_time TEXT NOT NULL DEFAULT '17:00', -- HH:MM (local)
  frequency TEXT NOT NULL DEFAULT 'weekly' CHECK (frequency IN ('weekly','biweekly','monthly')),
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','stopped','completed')),
  reminders_enabled INTEGER NOT NULL DEFAULT 1,
  paid_total INTEGER NOT NULL DEFAULT 0,
  archived_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_students_archived ON students(archived_at);
CREATE INDEX idx_students_created ON students(created_at);

CREATE TABLE student_subjects (
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  PRIMARY KEY (student_id, subject_id)
);
CREATE INDEX idx_student_subjects_subject ON student_subjects(subject_id);

CREATE TABLE installments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  due_date TEXT NOT NULL,     -- YYYY-MM-DD local
  due_time TEXT NOT NULL,     -- HH:MM local
  due_at INTEGER NOT NULL,    -- epoch ms (UTC) of local due date+time
  note TEXT NOT NULL DEFAULT '',
  paid_amount INTEGER NOT NULL DEFAULT 0,
  is_paid INTEGER NOT NULL DEFAULT 0,
  paid_at TEXT,               -- date the installment became fully paid
  n_custom INTEGER,           -- notification markers (epoch ms when sent)
  n_day INTEGER,
  n_hour INTEGER,
  n_due INTEGER,
  n_overdue INTEGER,
  n_overdue_count INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_installments_student ON installments(student_id, seq);
CREATE INDEX idx_installments_due ON installments(is_paid, due_at);
CREATE INDEX idx_installments_date ON installments(due_date);

CREATE TABLE payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL CHECK (amount > 0),
  paid_on TEXT NOT NULL,      -- YYYY-MM-DD
  method TEXT NOT NULL DEFAULT 'cash',
  note TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES admins(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_payments_student ON payments(student_id, paid_on);
CREATE INDEX idx_payments_date ON payments(paid_on);
CREATE INDEX idx_payments_created ON payments(created_at);

CREATE TABLE push_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id INTEGER REFERENCES admins(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT,
  created_at INTEGER NOT NULL,
  last_success_at INTEGER,
  fail_count INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL,          -- remind_custom | remind_day | remind_hour | due | overdue | payment | completed | new_student | test
  student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
  installment_id INTEGER REFERENCES installments(id) ON DELETE SET NULL,
  student_name TEXT,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  url TEXT,
  created_at INTEGER NOT NULL,
  read_at INTEGER,
  delivered INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_notifications_created ON notifications(created_at);
CREATE INDEX idx_notifications_student ON notifications(student_id, created_at);

-- Default reference data (editable from the settings page)
INSERT INTO subjects (name, sort) VALUES
  ('اللغة العربية', 1), ('اللغة الإنجليزية', 2), ('الرياضيات', 3), ('الفيزياء', 4), ('الاجتماعيات', 5);

INSERT INTO grades (name, sort) VALUES
  ('الأول المتوسط', 1), ('الثاني المتوسط', 2), ('الثالث المتوسط', 3),
  ('الرابع الإعدادي', 4), ('الخامس الإعدادي', 5), ('السادس الإعدادي', 6);
