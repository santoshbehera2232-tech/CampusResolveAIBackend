-- =========================================================
-- CampusResolve AI — Supabase PostgreSQL Schema & RLS
-- Migration 001: Core tables, indexes, triggers, RLS, Storage
-- =========================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_trgm;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- Sequence for human-readable ticket numbers
CREATE SEQUENCE IF NOT EXISTS complaint_ticket_seq START 1001;

-- Helper function: updated_at trigger
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- =========================================================
-- 1. profiles
-- =========================================================
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
  student_roll_number TEXT,
  department_or_hostel TEXT,
  phone TEXT,
  preferred_language TEXT NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'hi', 'or')),
  email_notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(email);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Helper function to check admin role without RLS recursion
CREATE OR REPLACE FUNCTION public.is_admin(user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = user_id AND role = 'admin'
  );
$$;

-- Automatically create profile on Supabase Auth signup
-- Role defaults strictly to 'student'; admin promotion must happen server-side / SQL migration
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (
    id,
    email,
    full_name,
    role,
    student_roll_number,
    department_or_hostel,
    preferred_language
  )
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(COALESCE(NEW.email, 'Student'), '@', 1)),
    'student',
    NEW.raw_user_meta_data->>'student_roll_number',
    NEW.raw_user_meta_data->>'department_or_hostel',
    CASE
      WHEN NEW.raw_user_meta_data->>'preferred_language' IN ('en', 'hi', 'or')
      THEN NEW.raw_user_meta_data->>'preferred_language'
      ELSE 'en'
    END
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- =========================================================
-- 2. departments
-- =========================================================
CREATE TABLE IF NOT EXISTS public.departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  contact_email TEXT,
  categories TEXT[] NOT NULL DEFAULT '{}',
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  availability_notes TEXT,
  active_ticket_count INTEGER NOT NULL DEFAULT 0 CHECK (active_ticket_count >= 0),
  max_concurrent_tickets INTEGER NOT NULL DEFAULT 25 CHECK (max_concurrent_tickets > 0),
  sla_hours INTEGER NOT NULL DEFAULT 24 CHECK (sla_hours > 0),
  fallback_department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_departments_available ON public.departments(is_available);
CREATE INDEX IF NOT EXISTS idx_departments_categories ON public.departments USING GIN(categories);

DROP TRIGGER IF EXISTS trg_departments_updated_at ON public.departments;
CREATE TRIGGER trg_departments_updated_at
  BEFORE UPDATE ON public.departments
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- =========================================================
-- 3. complaints
-- =========================================================
CREATE TABLE IF NOT EXISTS public.complaints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number TEXT UNIQUE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  location TEXT NOT NULL,
  category TEXT NOT NULL CHECK (
    category IN (
      'Electricity', 'Water', 'Wi-Fi', 'Computer',
      'Projector', 'Cleanliness', 'Hostel', 'Infrastructure', 'Other'
    )
  ),
  language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'hi', 'or')),
  image_path TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (
    status IN (
      'OPEN', 'PENDING APPROVAL', 'ASSIGNED', 'IN PROGRESS',
      'RESOLVED', 'DUPLICATE', 'REJECTED', 'WITHDRAWN'
    )
  ),
  urgency TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (urgency IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  ai_summary TEXT,
  ai_understanding JSONB,
  ai_investigation JSONB,
  ai_resolution_plan JSONB,
  duplicate_of_id UUID REFERENCES public.complaints(id) ON DELETE SET NULL,
  assigned_department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  resolution_notes TEXT,
  workflow_run_id TEXT,
  workflow_status TEXT NOT NULL DEFAULT 'QUEUED' CHECK (
    workflow_status IN (
      'QUEUED', 'RUNNING', 'WAITING_APPROVAL', 'COMPLETED',
      'DUPLICATE_STOPPED', 'REJECTED_STOPPED', 'FAILED', 'DEAD_LETTER'
    )
  ),
  workflow_checkpoint JSONB,
  submission_idempotency_key TEXT UNIQUE,
  next_follow_up_at TIMESTAMPTZ,
  follow_up_count INTEGER NOT NULL DEFAULT 0,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION generate_complaint_ticket_number()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.ticket_number IS NULL THEN
    NEW.ticket_number := 'CMP-' || EXTRACT(YEAR FROM NOW())::TEXT || '-' || LPAD(nextval('complaint_ticket_seq')::TEXT, 5, '0');
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_complaints_ticket_number ON public.complaints;
CREATE TRIGGER trg_complaints_ticket_number
  BEFORE INSERT ON public.complaints
  FOR EACH ROW EXECUTE FUNCTION generate_complaint_ticket_number();

DROP TRIGGER IF EXISTS trg_complaints_updated_at ON public.complaints;
CREATE TRIGGER trg_complaints_updated_at
  BEFORE UPDATE ON public.complaints
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_complaints_student_id ON public.complaints(student_id);
CREATE INDEX IF NOT EXISTS idx_complaints_status ON public.complaints(status);
CREATE INDEX IF NOT EXISTS idx_complaints_category ON public.complaints(category);
CREATE INDEX IF NOT EXISTS idx_complaints_department ON public.complaints(assigned_department_id);
CREATE INDEX IF NOT EXISTS idx_complaints_created_at ON public.complaints(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_complaints_follow_up ON public.complaints(next_follow_up_at)
  WHERE status IN ('ASSIGNED', 'IN PROGRESS');
DO $$
BEGIN
  CREATE INDEX IF NOT EXISTS idx_complaints_title_trgm ON public.complaints USING GIN(title gin_trgm_ops);
  CREATE INDEX IF NOT EXISTS idx_complaints_desc_trgm ON public.complaints USING GIN(description gin_trgm_ops);
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- =========================================================
-- 4. approval_requests
-- =========================================================
CREATE TABLE IF NOT EXISTS public.approval_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id UUID NOT NULL REFERENCES public.complaints(id) ON DELETE CASCADE,
  proposed_department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  alternative_department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  proposed_priority TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (proposed_priority IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  proposed_steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  investigation_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  ai_confidence NUMERIC(4,3),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'MODIFIED')),
  decided_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  decided_at TIMESTAMPTZ,
  decision_reason TEXT,
  approved_department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  approved_priority TEXT CHECK (approved_priority IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_approval_requests_complaint ON public.approval_requests(complaint_id);
CREATE INDEX IF NOT EXISTS idx_approval_requests_status ON public.approval_requests(status);

DROP TRIGGER IF EXISTS trg_approval_requests_updated_at ON public.approval_requests;
CREATE TRIGGER trg_approval_requests_updated_at
  BEFORE UPDATE ON public.approval_requests
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- =========================================================
-- 5. complaint_history
-- =========================================================
CREATE TABLE IF NOT EXISTS public.complaint_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id UUID NOT NULL REFERENCES public.complaints(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_role TEXT NOT NULL CHECK (actor_role IN ('student', 'admin', 'system', 'adk_agent')),
  event_type TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  note TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_complaint_history_complaint ON public.complaint_history(complaint_id, created_at ASC);

-- =========================================================
-- 6. agent_logs
-- =========================================================
CREATE TABLE IF NOT EXISTS public.agent_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id UUID NOT NULL REFERENCES public.complaints(id) ON DELETE CASCADE,
  workflow_run_id TEXT NOT NULL,
  node_name TEXT NOT NULL,
  agent_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('STARTED', 'COMPLETED', 'WAITING', 'SKIPPED', 'FAILED', 'RETRYING', 'DEAD_LETTER')),
  attempt INTEGER NOT NULL DEFAULT 1,
  input_ref JSONB NOT NULL DEFAULT '{}'::jsonb,
  output_ref JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_summary TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ,
  duration_ms INTEGER
);

CREATE INDEX IF NOT EXISTS idx_agent_logs_complaint ON public.agent_logs(complaint_id, started_at ASC);
CREATE INDEX IF NOT EXISTS idx_agent_logs_run ON public.agent_logs(workflow_run_id);

-- =========================================================
-- 7. notifications
-- =========================================================
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id UUID REFERENCES public.complaints(id) ON DELETE SET NULL,
  approval_request_id UUID REFERENCES public.approval_requests(id) ON DELETE SET NULL,
  recipient_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  recipient_email TEXT NOT NULL,
  command_name TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'hi', 'or')),
  subject TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('brevo_api', 'brevo_smtp')),
  status TEXT NOT NULL DEFAULT 'QUEUED' CHECK (
    status IN ('QUEUED', 'SENT', 'DELIVERED', 'DEFERRED', 'BOUNCED', 'BLOCKED', 'FAILED', 'DEAD_LETTER')
  ),
  provider_message_id TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  next_retry_at TIMESTAMPTZ,
  last_error TEXT,
  payload_meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  audit_log JSONB NOT NULL DEFAULT '[]'::jsonb,
  sent_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_complaint ON public.notifications(complaint_id);
CREATE INDEX IF NOT EXISTS idx_notifications_status ON public.notifications(status);
CREATE INDEX IF NOT EXISTS idx_notifications_message_id ON public.notifications(provider_message_id);
CREATE INDEX IF NOT EXISTS idx_notifications_retry ON public.notifications(next_retry_at)
  WHERE status IN ('QUEUED', 'FAILED', 'DEFERRED');

DROP TRIGGER IF EXISTS trg_notifications_updated_at ON public.notifications;
CREATE TRIGGER trg_notifications_updated_at
  BEFORE UPDATE ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- =========================================================
-- Durable Workflow Jobs Queue (for server-restart recovery)
-- =========================================================
CREATE TABLE IF NOT EXISTS public.workflow_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id UUID NOT NULL REFERENCES public.complaints(id) ON DELETE CASCADE,
  job_type TEXT NOT NULL CHECK (job_type IN ('START_WORKFLOW', 'RESUME_APPROVAL', 'FOLLOW_UP_CHECK')),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'DEAD_LETTER')),
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  scheduled_for TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_error TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_workflow_jobs_pending ON public.workflow_jobs(scheduled_for)
  WHERE status IN ('PENDING', 'FAILED');

DROP TRIGGER IF EXISTS trg_workflow_jobs_updated_at ON public.workflow_jobs;
CREATE TRIGGER trg_workflow_jobs_updated_at
  BEFORE UPDATE ON public.workflow_jobs
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- =========================================================
-- Transactional Ticket Assignment Helper RPC
-- =========================================================
CREATE OR REPLACE FUNCTION public.assign_complaint_ticket_tx(
  p_complaint_id UUID,
  p_approval_request_id UUID,
  p_department_id UUID,
  p_urgency TEXT,
  p_actor_id UUID,
  p_note TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prev_status TEXT;
  v_prev_dept UUID;
BEGIN
  SELECT status, assigned_department_id
    INTO v_prev_status, v_prev_dept
    FROM public.complaints
    WHERE id = p_complaint_id
    FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Complaint % not found', p_complaint_id;
  END IF;

  IF v_prev_status NOT IN ('PENDING APPROVAL', 'OPEN') THEN
    RAISE EXCEPTION 'Complaint % in status % cannot be assigned', p_complaint_id, v_prev_status;
  END IF;

  UPDATE public.complaints
    SET status = 'ASSIGNED',
        assigned_department_id = p_department_id,
        urgency = COALESCE(p_urgency, urgency),
        workflow_status = 'COMPLETED',
        next_follow_up_at = NOW() + INTERVAL '24 hours'
    WHERE id = p_complaint_id;

  IF v_prev_dept IS DISTINCT FROM p_department_id THEN
    UPDATE public.departments
      SET active_ticket_count = active_ticket_count + 1
      WHERE id = p_department_id;
  END IF;

  INSERT INTO public.complaint_history (
    complaint_id, actor_id, actor_role, event_type, from_status, to_status, note, metadata
  ) VALUES (
    p_complaint_id,
    p_actor_id,
    'adk_agent',
    'TICKET_ASSIGNED',
    v_prev_status,
    'ASSIGNED',
    p_note,
    jsonb_build_object('approval_request_id', p_approval_request_id, 'department_id', p_department_id)
  );

  RETURN jsonb_build_object('ok', true, 'complaint_id', p_complaint_id, 'status', 'ASSIGNED');
END;
$$;

-- =========================================================
-- ROW LEVEL SECURITY (RLS)
-- =========================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.complaints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.approval_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.complaint_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workflow_jobs ENABLE ROW LEVEL SECURITY;

-- profiles policies
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can view own profile"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Users can update own profile non-role" ON public.profiles;
CREATE POLICY "Users can update own profile non-role"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid())
  );

DROP POLICY IF EXISTS "Admins manage all profiles" ON public.profiles;
CREATE POLICY "Admins manage all profiles"
  ON public.profiles FOR ALL
  USING (public.is_admin(auth.uid()));

-- departments policies (authenticated read, admin write)
DROP POLICY IF EXISTS "Authenticated users can read departments" ON public.departments;
CREATE POLICY "Authenticated users can read departments"
  ON public.departments FOR SELECT
  TO authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "Admins manage departments" ON public.departments;
CREATE POLICY "Admins manage departments"
  ON public.departments FOR ALL
  USING (public.is_admin(auth.uid()));

-- complaints policies
DROP POLICY IF EXISTS "Students view own complaints" ON public.complaints;
CREATE POLICY "Students view own complaints"
  ON public.complaints FOR SELECT
  USING (auth.uid() = student_id OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Students insert own complaints" ON public.complaints;
CREATE POLICY "Students insert own complaints"
  ON public.complaints FOR INSERT
  WITH CHECK (auth.uid() = student_id);

DROP POLICY IF EXISTS "Students withdraw own open complaints" ON public.complaints;
CREATE POLICY "Students withdraw own open complaints"
  ON public.complaints FOR UPDATE
  USING (auth.uid() = student_id AND status IN ('OPEN', 'PENDING APPROVAL'))
  WITH CHECK (auth.uid() = student_id AND status = 'WITHDRAWN');

DROP POLICY IF EXISTS "Admins manage all complaints" ON public.complaints;
CREATE POLICY "Admins manage all complaints"
  ON public.complaints FOR ALL
  USING (public.is_admin(auth.uid()));

-- approval_requests policies (admin only)
DROP POLICY IF EXISTS "Admins manage approval requests" ON public.approval_requests;
CREATE POLICY "Admins manage approval requests"
  ON public.approval_requests FOR ALL
  USING (public.is_admin(auth.uid()));

-- complaint_history policies (students read own complaint history, admins all)
DROP POLICY IF EXISTS "Users view history of accessible complaints" ON public.complaint_history;
CREATE POLICY "Users view history of accessible complaints"
  ON public.complaint_history FOR SELECT
  USING (
    public.is_admin(auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.complaints c
      WHERE c.id = complaint_id AND c.student_id = auth.uid()
    )
  );

-- agent_logs policies (admin only)
DROP POLICY IF EXISTS "Admins view agent logs" ON public.agent_logs;
CREATE POLICY "Admins view agent logs"
  ON public.agent_logs FOR SELECT
  USING (public.is_admin(auth.uid()));

-- notifications policies (admin only; users see status on complaint timeline if needed)
DROP POLICY IF EXISTS "Admins manage notifications" ON public.notifications;
CREATE POLICY "Admins manage notifications"
  ON public.notifications FOR ALL
  USING (public.is_admin(auth.uid()));

-- workflow_jobs policies (admin only)
DROP POLICY IF EXISTS "Admins view workflow jobs" ON public.workflow_jobs;
CREATE POLICY "Admins view workflow jobs"
  ON public.workflow_jobs FOR SELECT
  USING (public.is_admin(auth.uid()));

-- =========================================================
-- Supabase Private Storage Bucket for Complaint Images
-- =========================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'complaint-images',
  'complaint-images',
  FALSE,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  DROP POLICY IF EXISTS "Students upload own complaint images" ON storage.objects;
  CREATE POLICY "Students upload own complaint images"
    ON storage.objects FOR INSERT
    TO authenticated
    WITH CHECK (
      bucket_id = 'complaint-images'
      AND (storage.foldername(name))[1] = auth.uid()::TEXT
    );

  DROP POLICY IF EXISTS "Students and admins read complaint images" ON storage.objects;
  CREATE POLICY "Students and admins read complaint images"
    ON storage.objects FOR SELECT
    TO authenticated
    USING (
      bucket_id = 'complaint-images'
      AND (
        (storage.foldername(name))[1] = auth.uid()::TEXT
        OR public.is_admin(auth.uid())
      )
    );
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Skipped storage.objects policy creation due to table ownership; backend service role handles private storage safely.';
END $$;
-- =========================================================
-- CampusResolve AI — Initial Campus Departments Seed
-- Migration 002: Operational campus departments & SLAs
-- =========================================================

INSERT INTO public.departments (code, name, description, contact_email, categories, is_available, availability_notes, max_concurrent_tickets, sla_hours)
VALUES
  ('ELEC', 'Electrical & Power Maintenance', 'Handles campus power outages, wiring faults, lighting, AC power, and generator backup.', 'electrical@campus.edu', ARRAY['Electricity'], TRUE, '24/7 campus electrical duty roster active', 30, 8),
  ('WATER', 'Water & Plumbing Services', 'Handles drinking water coolers, pipeline leaks, overhead tanks, and washroom plumbing.', 'plumbing@campus.edu', ARRAY['Water'], TRUE, 'Standard shift 07:00-21:00; emergency valve team on call', 25, 12),
  ('WIFI', 'Campus Network & Wi-Fi NOC', 'Manages hostel and academic block Wi-Fi access points, switches, and authentication.', 'network@campus.edu', ARRAY['Wi-Fi'], TRUE, 'NOC active Mon-Sat 08:00-22:00', 40, 12),
  ('ITLAB', 'Computer & Lab Systems', 'Repairs lab desktops, campus software licenses, OS issues, and lab peripherals.', 'it-labs@campus.edu', ARRAY['Computer'], TRUE, 'Lab engineers available during academic hours', 35, 24),
  ('AVMEDIA', 'Audio-Visual & Classroom Tech', 'Maintains lecture hall projectors, smart boards, microphones, and podium systems.', 'av-support@campus.edu', ARRAY['Projector'], TRUE, 'Rapid classroom support 08:00-18:00', 20, 6),
  ('SAN', 'Sanitation & Housekeeping', 'Oversees academic buildings, corridors, washrooms, and waste disposal cleanliness.', 'housekeeping@campus.edu', ARRAY['Cleanliness'], TRUE, 'Daily morning and afternoon rounds', 40, 10),
  ('HOSTEL', 'Hostel Warden & Residential Care', 'Handles hostel room maintenance, mess infrastructure, and residential issues.', 'hostel-office@campus.edu', ARRAY['Hostel'], TRUE, 'Warden desk staffed daily', 35, 16),
  ('INFRA', 'Civil & Campus Infrastructure', 'Repairs furniture, doors, windows, roofing, roads, and structural damage.', 'estate-infra@campus.edu', ARRAY['Infrastructure'], TRUE, 'Inspection scheduled within 1 business day', 25, 48),
  ('GEN', 'Central Campus Helpdesk', 'General triage and cross-department coordination for uncategorized requests.', 'helpdesk@campus.edu', ARRAY['Other'], TRUE, 'Always available as fallback routing desk', 50, 24)
ON CONFLICT (code) DO NOTHING;

-- Link fallback department to Central Campus Helpdesk
UPDATE public.departments d
SET fallback_department_id = g.id
FROM public.departments g
WHERE g.code = 'GEN'
  AND d.code <> 'GEN'
  AND d.fallback_department_id IS NULL;
-- =========================================================
-- CampusResolve AI — Backfill existing auth.users into profiles
-- Migration 003: Safe idempotent backfill
-- =========================================================

INSERT INTO public.profiles (
  id,
  email,
  full_name,
  role,
  student_roll_number,
  department_or_hostel,
  preferred_language
)
SELECT
  id,
  COALESCE(email, ''),
  COALESCE(raw_user_meta_data->>'full_name', split_part(COALESCE(email, 'Student'), '@', 1)),
  'student',
  raw_user_meta_data->>'student_roll_number',
  raw_user_meta_data->>'department_or_hostel',
  CASE
    WHEN raw_user_meta_data->>'preferred_language' IN ('en', 'hi', 'or')
    THEN raw_user_meta_data->>'preferred_language'
    ELSE 'en'
  END
FROM auth.users
ON CONFLICT (id) DO NOTHING;
-- =========================================================
-- CampusResolve AI — Admin Portal & Student-Admin Integration
-- Migration 004: Upgrade existing tables, RLS, and Realtime
-- Safe to run on top of 001 + 002 + 003 (idempotent)
-- =========================================================

-- 1. Upgrade profiles role constraint to support 'super_admin'
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check CHECK (role IN ('student', 'admin', 'super_admin'));

CREATE OR REPLACE FUNCTION public.is_admin(user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = user_id AND role IN ('admin', 'super_admin')
  );
$$;

-- 2. Upgrade complaints table with staff assignment, SLAs, resolution reports, student confirmation & priority assessment
ALTER TABLE public.complaints DROP CONSTRAINT IF EXISTS complaints_status_check;
ALTER TABLE public.complaints
  ADD CONSTRAINT complaints_status_check CHECK (
    status IN (
      'OPEN',
      'PENDING APPROVAL',
      'UNDER INVESTIGATION',
      'ASSIGNED',
      'IN PROGRESS',
      'INFO_REQUESTED',
      'RESOLVED',
      'REOPENED',
      'DUPLICATE',
      'REJECTED',
      'WITHDRAWN'
    )
  );

ALTER TABLE public.complaints
  ADD COLUMN IF NOT EXISTS assigned_staff_name TEXT,
  ADD COLUMN IF NOT EXISTS assigned_staff_email TEXT,
  ADD COLUMN IF NOT EXISTS due_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS overdue_escalated BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS resolution_report JSONB,
  ADD COLUMN IF NOT EXISTS student_confirmed_resolved BOOLEAN,
  ADD COLUMN IF NOT EXISTS student_feedback TEXT,
  ADD COLUMN IF NOT EXISTS student_confirmed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reopened_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ai_priority_assessment JSONB;

CREATE INDEX IF NOT EXISTS idx_complaints_due_at ON public.complaints(due_at)
  WHERE status IN ('ASSIGNED', 'IN PROGRESS', 'REOPENED');

-- Update student RLS policy on complaints so students can confirm resolution or withdraw own open complaints,
-- but CANNOT alter admin-controlled statuses directly via client Supabase SDK.
DROP POLICY IF EXISTS "Students withdraw own open complaints" ON public.complaints;
CREATE POLICY "Students withdraw own open complaints"
  ON public.complaints FOR UPDATE
  USING (auth.uid() = student_id AND status IN ('OPEN', 'PENDING APPROVAL'))
  WITH CHECK (auth.uid() = student_id AND status = 'WITHDRAWN');

-- 3. Upgrade complaint_history with private internal admin note isolation
ALTER TABLE public.complaint_history
  ADD COLUMN IF NOT EXISTS is_internal BOOLEAN NOT NULL DEFAULT FALSE;

DROP POLICY IF EXISTS "Users view history of accessible complaints" ON public.complaint_history;
CREATE POLICY "Users view history of accessible complaints"
  ON public.complaint_history FOR SELECT
  USING (
    public.is_admin(auth.uid())
    OR (
      is_internal = FALSE
      AND EXISTS (
        SELECT 1 FROM public.complaints c
        WHERE c.id = complaint_id AND c.student_id = auth.uid()
      )
    )
  );

-- 4. Upgrade notifications table to support both Brevo Email and In-App notifications cleanly
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_provider_check;
ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_provider_check CHECK (provider IN ('brevo_api', 'brevo_smtp', 'in_app'));

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_status_check;
ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_status_check CHECK (
    status IN ('QUEUED', 'SENT', 'DELIVERED', 'DEFERRED', 'BOUNCED', 'BLOCKED', 'FAILED', 'DEAD_LETTER', 'UNREAD', 'READ')
  );

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS channel TEXT NOT NULL DEFAULT 'email' CHECK (channel IN ('email', 'in_app')),
  ADD COLUMN IF NOT EXISTS message TEXT,
  ADD COLUMN IF NOT EXISTS action_url TEXT,
  ADD COLUMN IF NOT EXISTS is_read BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_notifications_in_app_recipient
  ON public.notifications(recipient_profile_id, is_read, created_at DESC)
  WHERE channel = 'in_app';

DROP POLICY IF EXISTS "Users read own in_app notifications" ON public.notifications;
CREATE POLICY "Users read own in_app notifications"
  ON public.notifications FOR SELECT
  USING (
    public.is_admin(auth.uid())
    OR (channel = 'in_app' AND recipient_profile_id = auth.uid())
  );

DROP POLICY IF EXISTS "Users mark own in_app notifications read" ON public.notifications;
CREATE POLICY "Users mark own in_app notifications read"
  ON public.notifications FOR UPDATE
  USING (channel = 'in_app' AND recipient_profile_id = auth.uid())
  WITH CHECK (channel = 'in_app' AND recipient_profile_id = auth.uid());

-- 5. Update transactional ticket assignment RPC to set SLA due_at as well
CREATE OR REPLACE FUNCTION public.assign_complaint_ticket_tx(
  p_complaint_id UUID,
  p_approval_request_id UUID,
  p_department_id UUID,
  p_urgency TEXT,
  p_actor_id UUID,
  p_note TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prev_status TEXT;
  v_prev_dept UUID;
  v_sla_hours INTEGER;
BEGIN
  SELECT status, assigned_department_id
    INTO v_prev_status, v_prev_dept
    FROM public.complaints
    WHERE id = p_complaint_id
    FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Complaint % not found', p_complaint_id;
  END IF;

  IF v_prev_status NOT IN ('PENDING APPROVAL', 'OPEN', 'UNDER INVESTIGATION') THEN
    RAISE EXCEPTION 'Complaint % in status % cannot be assigned', p_complaint_id, v_prev_status;
  END IF;

  SELECT sla_hours INTO v_sla_hours FROM public.departments WHERE id = p_department_id;

  UPDATE public.complaints
    SET status = 'ASSIGNED',
        assigned_department_id = p_department_id,
        urgency = COALESCE(p_urgency, urgency),
        workflow_status = 'COMPLETED',
        due_at = NOW() + make_interval(hours => COALESCE(v_sla_hours, 24)),
        next_follow_up_at = NOW() + INTERVAL '24 hours'
    WHERE id = p_complaint_id;

  IF v_prev_dept IS DISTINCT FROM p_department_id THEN
    UPDATE public.departments
      SET active_ticket_count = active_ticket_count + 1
      WHERE id = p_department_id;
  END IF;

  INSERT INTO public.complaint_history (
    complaint_id, actor_id, actor_role, event_type, from_status, to_status, note, is_internal, metadata
  ) VALUES (
    p_complaint_id,
    p_actor_id,
    'adk_agent',
    'TICKET_ASSIGNED',
    v_prev_status,
    'ASSIGNED',
    p_note,
    FALSE,
    jsonb_build_object('approval_request_id', p_approval_request_id, 'department_id', p_department_id)
  );

  RETURN jsonb_build_object('ok', true, 'complaint_id', p_complaint_id, 'status', 'ASSIGNED');
END;
$$;

-- 6. Enable Supabase Realtime publication for live Student <-> Admin sync
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'complaints'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.complaints;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'complaint_history'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.complaint_history;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'approval_requests'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.approval_requests;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Realtime publication update skipped: %', SQLERRM;
END $$;

-- =========================================================
-- PART 5: Migration 005 — Automation & AI Intelligence Upgrade
-- =========================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS sms_notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS staff_title TEXT,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE public.complaints
  ADD COLUMN IF NOT EXISTS after_image_path TEXT,
  ADD COLUMN IF NOT EXISTS after_image_uploaded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS after_image_uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS ai_image_analysis JSONB,
  ADD COLUMN IF NOT EXISTS before_after_verification JSONB,
  ADD COLUMN IF NOT EXISTS ai_recommendations JSONB;

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_provider_check;
ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_provider_check
  CHECK (provider IN ('brevo_api', 'brevo_smtp', 'brevo_sms', 'twilio_sms', 'in_app'));

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_channel_check;
ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_channel_check
  CHECK (channel IN ('email', 'sms', 'in_app'));

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_status_check;
ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_status_check
  CHECK (
    status IN (
      'QUEUED', 'SENT', 'DELIVERED', 'DEFERRED', 'BOUNCED', 'BLOCKED',
      'FAILED', 'DEAD_LETTER', 'UNREAD', 'READ', 'SKIPPED_NO_CREDENTIALS'
    )
  );

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS event_type TEXT,
  ADD COLUMN IF NOT EXISTS recipient_phone TEXT,
  ADD COLUMN IF NOT EXISTS error_message TEXT;

CREATE TABLE IF NOT EXISTS public.ai_image_analyses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  complaint_id UUID REFERENCES public.complaints(id) ON DELETE SET NULL,
  image_path TEXT NOT NULL,
  user_description TEXT,
  campus_location TEXT,
  selected_category TEXT,
  model_used TEXT NOT NULL,
  validation_status TEXT NOT NULL CHECK (
    validation_status IN ('Valid Issue Evidence', 'Needs Manual Verification', 'Unclear Image', 'Irrelevant Image')
  ),
  severity TEXT CHECK (severity IN ('Low', 'Medium', 'High', 'Critical')),
  priority TEXT CHECK (priority IN ('Low', 'Medium', 'High', 'Urgent')),
  recommended_department TEXT,
  analysis_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.workflow_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id UUID NOT NULL REFERENCES public.complaints(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  previous_status TEXT,
  new_status TEXT NOT NULL,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_role TEXT NOT NULL DEFAULT 'system',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  idempotency_key TEXT NOT NULL UNIQUE,
  processed BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ai_recommendations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id UUID REFERENCES public.complaints(id) ON DELETE CASCADE,
  recommendation_type TEXT NOT NULL CHECK (
    recommendation_type IN ('SIMILAR_CLUSTER', 'HOTSPOT_ALERT', 'DEPARTMENT_ROUTING', 'PRIORITY_ESCALATION', 'PREVENTIVE_MAINTENANCE')
  ),
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  recommended_department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  recommended_priority TEXT CHECK (recommended_priority IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  hotspot_location TEXT,
  related_complaint_ids UUID[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'DISMISSED')),
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  decision_note TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.ai_image_analyses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workflow_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_recommendations ENABLE ROW LEVEL SECURITY;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('resolution-images', 'resolution-images', FALSE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

NOTIFY pgrst, 'reload schema';
