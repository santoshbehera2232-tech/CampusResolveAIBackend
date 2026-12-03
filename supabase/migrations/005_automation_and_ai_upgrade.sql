-- =========================================================
-- CampusResolve AI — Automation & AI Intelligence Upgrade
-- Migration 005: Email+SMS Workflow Events, Gemini Image Analysis,
-- Before/After Evidence Storage, AI Recommendations, Staff Mgmt
-- Safe & idempotent on top of 001 + 002 + 003 + 004
-- =========================================================

-- 1. Upgrade profiles for Staff Management & SMS preferences
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS sms_notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS staff_title TEXT,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_profiles_role_active ON public.profiles(role, is_active);

-- 2. Upgrade complaints with Before/After evidence & AI analysis fields
ALTER TABLE public.complaints
  ADD COLUMN IF NOT EXISTS after_image_path TEXT,
  ADD COLUMN IF NOT EXISTS after_image_uploaded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS after_image_uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS ai_image_analysis JSONB,
  ADD COLUMN IF NOT EXISTS before_after_verification JSONB,
  ADD COLUMN IF NOT EXISTS ai_recommendations JSONB;

-- 3. Upgrade notifications table for full multi-channel (Email + SMS + In-App) audit history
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

CREATE INDEX IF NOT EXISTS idx_notifications_channel_status ON public.notifications(channel, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_event_type ON public.notifications(event_type);

-- 4. AI Image Analyses table (Gemini Multimodal Inspections)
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
    validation_status IN (
      'Valid Issue Evidence',
      'Needs Manual Verification',
      'Unclear Image',
      'Irrelevant Image'
    )
  ),
  severity TEXT CHECK (severity IN ('Low', 'Medium', 'High', 'Critical')),
  priority TEXT CHECK (priority IN ('Low', 'Medium', 'High', 'Urgent')),
  recommended_department TEXT,
  analysis_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_image_analyses_user ON public.ai_image_analyses(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_image_analyses_complaint ON public.ai_image_analyses(complaint_id);

DROP TRIGGER IF EXISTS trg_ai_image_analyses_updated_at ON public.ai_image_analyses;
CREATE TRIGGER trg_ai_image_analyses_updated_at
  BEFORE UPDATE ON public.ai_image_analyses
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 5. Event-Driven Workflow Events log (tracks every status transition & trigger)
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

CREATE INDEX IF NOT EXISTS idx_workflow_events_complaint ON public.workflow_events(complaint_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_workflow_events_type ON public.workflow_events(event_type, created_at DESC);

-- 6. AI Recommendations table (Hotspots, Cluster Detection, Routing Proposals)
CREATE TABLE IF NOT EXISTS public.ai_recommendations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id UUID REFERENCES public.complaints(id) ON DELETE CASCADE,
  recommendation_type TEXT NOT NULL CHECK (
    recommendation_type IN (
      'SIMILAR_CLUSTER',
      'HOTSPOT_ALERT',
      'DEPARTMENT_ROUTING',
      'PRIORITY_ESCALATION',
      'PREVENTIVE_MAINTENANCE'
    )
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

CREATE INDEX IF NOT EXISTS idx_ai_recommendations_status ON public.ai_recommendations(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_recommendations_complaint ON public.ai_recommendations(complaint_id);

DROP TRIGGER IF EXISTS trg_ai_recommendations_updated_at ON public.ai_recommendations;
CREATE TRIGGER trg_ai_recommendations_updated_at
  BEFORE UPDATE ON public.ai_recommendations
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 7. RLS Policies for new tables
ALTER TABLE public.ai_image_analyses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workflow_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_recommendations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own ai analyses" ON public.ai_image_analyses;
CREATE POLICY "Users read own ai analyses"
  ON public.ai_image_analyses FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Users insert own ai analyses" ON public.ai_image_analyses;
CREATE POLICY "Users insert own ai analyses"
  ON public.ai_image_analyses FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admins manage ai analyses" ON public.ai_image_analyses;
CREATE POLICY "Admins manage ai analyses"
  ON public.ai_image_analyses FOR ALL
  USING (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Users view accessible workflow events" ON public.workflow_events;
CREATE POLICY "Users view accessible workflow events"
  ON public.workflow_events FOR SELECT
  USING (
    public.is_admin(auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.complaints c
      WHERE c.id = complaint_id AND c.student_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Admins manage ai recommendations" ON public.ai_recommendations;
CREATE POLICY "Admins manage ai recommendations"
  ON public.ai_recommendations FOR ALL
  USING (public.is_admin(auth.uid()));

-- 8. Private Supabase Storage Bucket for Resolution After-Images
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'resolution-images',
  'resolution-images',
  FALSE,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  DROP POLICY IF EXISTS "Admins upload resolution images" ON storage.objects;
  CREATE POLICY "Admins upload resolution images"
    ON storage.objects FOR INSERT
    TO authenticated
    WITH CHECK (bucket_id = 'resolution-images' AND public.is_admin(auth.uid()));

  DROP POLICY IF EXISTS "Authenticated users read accessible resolution images" ON storage.objects;
  CREATE POLICY "Authenticated users read accessible resolution images"
    ON storage.objects FOR SELECT
    TO authenticated
    USING (bucket_id = 'resolution-images');
END $$;

-- Allow users to also read their own email/sms notifications in history view
DROP POLICY IF EXISTS "Users read own notifications across channels" ON public.notifications;
CREATE POLICY "Users read own notifications across channels"
  ON public.notifications FOR SELECT
  USING (public.is_admin(auth.uid()) OR recipient_profile_id = auth.uid());

-- Reload PostgREST schema cache
NOTIFY pgrst, 'reload schema';
