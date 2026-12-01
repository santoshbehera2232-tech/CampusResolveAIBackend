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
