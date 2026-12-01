export const FAQS = [
  {
    question: 'How does CampusResolve AI process a student complaint?',
    answer: 'When a student submits a complaint, Express validates and persists it in Supabase, triggers a Brevo confirmation email, and starts a deterministic Google ADK graph workflow. Agent 1 understands English, Hindi, or Odia input; Agent 2 checks Supabase for duplicates; Agent 3 proposes a department and priority; and the workflow pauses for administrator approval before Agent 4 assigns the ticket and schedules follow-ups.'
  },
  {
    question: 'Can an AI agent automatically assign tickets without human approval?',
    answer: 'No. CampusResolve AI enforces a strict Human Approval Gate. AI agents only generate a proposal stored as PENDING in Supabase. An authenticated administrator must explicitly approve, modify, or reject the proposal before any department ticket assignment occurs.'
  },
  {
    question: 'Which languages are supported for complaint intake and notifications?',
    answer: 'Students can submit complaints and receive Brevo transactional email notifications in English, Hindi, and Odia. All user-supplied values are HTML-escaped and paired with plain-text alternatives.'
  },
  {
    question: 'How are student complaints and uploaded images protected?',
    answer: 'Supabase Row Level Security restricts students to viewing only their own complaints, while administrators have full operational visibility. Uploaded images are validated, converted to optimized WebP, and stored in a private Supabase Storage bucket accessed only via short-lived signed URLs.'
  },
  {
    question: 'How does duplicate detection prevent redundant maintenance tickets?',
    answer: 'The Investigation Agent searches active complaints in Supabase by category, location, text similarity, and status. If an exact duplicate is confirmed at the duplicate decision gate, the workflow halts new ticket creation, links the report to the existing ticket, and notifies the student.'
  },
  {
    question: 'How does Brevo transactional email reliability work?',
    answer: 'Notifications are executed exclusively by a backend command service using either the Brevo Transactional Email API or Brevo SMTP relay with strict TLS verification, idempotency keys, exponential backoff retries, and webhook delivery tracking.'
  }
];
