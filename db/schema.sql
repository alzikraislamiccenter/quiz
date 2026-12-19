CREATE TABLE IF NOT EXISTS quiz_submissions (
  id uuid PRIMARY KEY,
  session_token_hash text NOT NULL UNIQUE,
  student_name text NOT NULL,
  father_name text NOT NULL,
  class_name text NOT NULL,
  roll_number text NOT NULL,
  contact_number text NOT NULL,
  questions jsonb NOT NULL,
  answers jsonb NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  submitted_at timestamptz,
  status text NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted', 'expired')),
  marks integer CHECK (marks BETWEEN 0 AND 20),
  email_state text NOT NULL DEFAULT 'pending' CHECK (email_state IN ('pending', 'sending', 'sent')),
  email_attempts integer NOT NULL DEFAULT 0,
  email_next_attempt_at timestamptz,
  email_claimed_at timestamptz,
  email_sent_at timestamptz,
  email_last_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS quiz_expiry_idx ON quiz_submissions (expires_at) WHERE status = 'in_progress';
CREATE INDEX IF NOT EXISTS quiz_email_idx ON quiz_submissions (email_next_attempt_at) WHERE email_state <> 'sent';
CREATE INDEX IF NOT EXISTS quiz_submitted_idx ON quiz_submissions (submitted_at DESC);

CREATE TABLE IF NOT EXISTS admin_login_attempts (
  ip_hash text PRIMARY KEY,
  attempts integer NOT NULL DEFAULT 0,
  window_started_at timestamptz NOT NULL DEFAULT now()
);
