export const EDITORIAL_AUTHOR = {
  name: 'CampusResolve Engineering & Editorial Desk',
  role: 'Systems Architecture & Higher-Ed Operations Editorial Team',
  experience: 'Distributed systems, campus infrastructure automation, and accessible civic-tech UX.',
  responsibility: 'Reviews all technical documentation, workflow specifications, and operational guides for accuracy against the live codebase.',
  avatar: '/images/editorial-team.webp'
};

export const ARTICLES = [
  {
    slug: 'agentic-triage-in-higher-education',
    title: 'Deterministic Graph Workflows vs. Unbounded Agent Loops in Campus Operations',
    description: 'How CampusResolve AI uses Google ADK graph workflows with explicit conditional edges and Pydantic validation to keep student complaint triage reliable and auditable.',
    publishedAt: '2026-11-15',
    readingTime: '6 min read',
    category: 'Agentic Architecture',
    sections: [
      {
        heading: 'Why Linear Prompt Chains Fail in Production Campus Support',
        paragraphs: [
          'University maintenance and IT helpdesks handle hundreds of overlapping tickets across hostels, lecture halls, and laboratories. When an AI integration relies on ad-hoc prompt chaining without schema boundaries or deterministic routing, a single malformed output can route an electrical hazard to the wrong department or create duplicate work orders.',
          'CampusResolve AI separates deterministic control flow from LLM reasoning. A Python Google ADK Workflow graph defines the exact node sequence and conditional edges in code, while specialist LlmAgent nodes handle language understanding, duplicate comparison, and resolution planning within strict Pydantic output schemas.'
        ]
      },
      {
        heading: 'Enforcing Duplicate Stops and Human Approval Gates',
        paragraphs: [
          'Before any ticket is assigned to a maintenance team, the Investigation Agent queries active Supabase records and feeds a deterministic duplicate gate. If an exact active match already exists for the same location and outage, the graph routes to handle_duplicate_stop, linking the student report instead of spawning redundant tickets.',
          'For unique complaints, the Resolution Planning Agent checks live department availability and capacity in PostgreSQL and creates a PENDING approval request. Execution pauses cleanly in durable storage until an authenticated administrator explicitly approves, modifies, or rejects the proposal.'
        ]
      }
    ]
  },
  {
    slug: 'multilingual-campus-support-english-hindi-odia',
    title: 'Designing Multilingual Complaint Intake Across English, Hindi, and Odia',
    description: 'Practical patterns for accepting student issues in English, Hindi, and Odia while preserving structured English summaries, department routing, and localized Brevo emails.',
    publishedAt: '2026-11-18',
    readingTime: '5 min read',
    category: 'Accessibility & UX',
    sections: [
      {
        heading: 'Lowering Friction for Residential and Technical Campuses',
        paragraphs: [
          'Students reporting urgent hostel water leaks, Wi-Fi dropouts, or lab equipment faults often express technical details fastest in their preferred language. Restricting portals to English-only forms delays reporting and leads to vague descriptions.',
          'CampusResolve AI lets students file complaints in English, Hindi, or Odia while preserving their original text verbatim in Supabase. Agent 1 (Complaint Understanding) normalizes the category, assesses urgency from stated facts without inventing details, and produces a concise English operational summary for technicians.'
        ]
      },
      {
        heading: 'Localized Transactional Email Notifications',
        paragraphs: [
          'Every notification template in the Brevo command service supports English, Hindi, and Odia variants with strict HTML escaping and plain-text fallbacks. Students receive status updates in their preferred language while administrators retain full audit visibility.'
        ]
      }
    ]
  },
  {
    slug: 'human-in-the-loop-governance-for-campus-operations',
    title: 'Human-in-the-Loop Governance: Keeping Administrators in Control of AI Assignments',
    description: 'Why CampusResolve AI never lets an LLM self-approve ticket assignments or send unverified emails, and how durable checkpoints survive server restarts.',
    publishedAt: '2026-11-22',
    readingTime: '5 min read',
    category: 'Governance & Security',
    sections: [
      {
        heading: 'Separating Proposal Generation from Execution Authority',
        paragraphs: [
          'Autonomous AI agents are valuable for triaging text, checking duplicate histories, and consulting SLA tables, but operational accountability belongs to campus administrators. In CampusResolve AI, no AI agent can assign a department or trigger an approval email without a verified administrator decision stored in approval_requests.',
          'Each decision records the administrator user ID, timestamp, reason, and any department or priority modifications. Only then does the post-approval Google ADK workflow invoke the transactional Supabase RPC and Brevo notification command.'
        ]
      },
      {
        heading: 'Idempotency, TLS Verification, and Row Level Security',
        paragraphs: [
          'Every complaint submission, approval request, and Brevo email dispatch carries a unique idempotency key to prevent duplicate tickets or duplicate emails during retries. Supabase Row Level Security ensures students can read only their own complaints and private image attachments.'
        ]
      }
    ]
  }
];
