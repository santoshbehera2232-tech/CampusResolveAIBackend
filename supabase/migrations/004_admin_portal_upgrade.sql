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
