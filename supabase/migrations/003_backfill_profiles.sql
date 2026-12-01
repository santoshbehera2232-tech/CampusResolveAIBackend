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
