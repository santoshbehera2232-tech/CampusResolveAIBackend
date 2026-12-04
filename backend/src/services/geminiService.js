import { config, isGeminiConfigured } from '../config.js';

const VALID_VALIDATION_STATUSES = [
  'Valid Issue Evidence',
  'Needs Manual Verification',
  'Unclear Image',
  'Irrelevant Image'
];

const VALID_VERIFICATION_OUTCOMES = [
  'Resolution Evidence Looks Consistent',
  'Further Inspection Recommended',
  'Insufficient Visual Evidence'
];

function extractJsonObject(rawText) {
  if (!rawText) return null;
  const trimmed = String(rawText).trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function callGemini({ parts, temperature = 0.2, timeoutMs = 45000 }) {
  if (!isGeminiConfigured()) {
    throw Object.assign(new Error('GEMINI_API_KEY is not configured on the backend server.'), { statusCode: 503 });
  }

  const model = config.geminiModel || 'gemini-3.1-flash-lite';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;

  let lastErr = null;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: {
            temperature,
            responseMimeType: 'application/json'
          }
        }),
        signal: controller.signal
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const msg = payload?.error?.message || response.statusText || 'Gemini API error';
        const err = Object.assign(new Error(`Gemini (${model}) request failed (${response.status}): ${msg}`), {
          statusCode: response.status >= 500 ? 503 : response.status
        });
        if ([429, 500, 502, 503, 504].includes(response.status) && attempt < 2) {
          lastErr = err;
          await new Promise((r) => setTimeout(r, 1500));
          continue;
        }
        throw err;
      }

      const text = payload?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || '')
        .join('\n')
        .trim();

      const parsed = extractJsonObject(text);
      if (!parsed) {
        throw new Error('Gemini returned non-JSON structured output.');
      }

      return { model, parsed };
    } catch (err) {
      if (err.name === 'AbortError') {
        lastErr = Object.assign(new Error('Gemini analysis timed out. Please try again.'), { statusCode: 504 });
      } else {
        lastErr = err;
      }
      if (attempt < 2 && (!lastErr.statusCode || lastErr.statusCode >= 500 || lastErr.statusCode === 429)) {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }
      throw lastErr;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}

/**
 * Analyzes a student-uploaded campus problem image with Gemini Vision + structured JSON.
 * Never invents fake confidence percentages or claims photographic authenticity as definitive proof.
 */
export async function analyzeCampusIssueImage({
  imageBuffer,
  mimeType = 'image/webp',
  description = '',
  location = '',
  selectedCategory = '',
  departments = []
}) {
  const deptNames = departments.map((d) => `${d.name} (${d.code})`).join(', ') ||
    'Electrical Maintenance, Plumbing & Water Works, Campus Wi-Fi & Network, IT Labs & Computers, Classroom AV & Projectors, Campus Sanitation, Hostel Maintenance, Civil & Structural Works, General Campus Support';

  const prompt = `You are CampusResolve AI Vision Inspector analyzing a student-submitted photograph for a campus issue.

Student Context:
- Selected Category/Department: ${selectedCategory || 'Not specified'}
- Campus Location: ${location || 'Not specified'}
- Student Description: ${description || 'No description provided'}
- Available Campus Departments: ${deptNames}

Inspect the uploaded photograph carefully and return STRICT JSON with these exact keys:
{
  "issue_title": "concise 4-10 word complaint title",
  "category": "one of Electricity, Water, Wi-Fi, Computer, Projector, Cleanliness, Hostel, Infrastructure, Other",
  "severity": "Low | Medium | High | Critical",
  "priority": "Low | Medium | High | Urgent",
  "validation_status": "Valid Issue Evidence | Needs Manual Verification | Unclear Image | Irrelevant Image",
  "validation_reason": "objective explanation of what is visually present vs student claim",
  "is_campus_maintenance_relevant": true or false,
  "has_visible_issue_evidence": true or false,
  "ai_observation": "2-4 sentence factual visual description of what is visible in the photo and potential hazard",
  "recommended_department": "exact best department name from Available Campus Departments",
  "immediate_actions": ["short actionable safety step 1", "step 2", "step 3"],
  "permanent_solution": ["technical repair step 1", "step 2", "step 3"],
  "required_materials": ["material or tool 1", "material 2"],
  "indicative_resolution_timeframe": "e.g., 4-8 hours or 1-2 days (strictly indicative)",
  "uncertainty_note": "honest statement noting AI visual limits (cannot verify timestamp, campus location authenticity, or internal hidden damage)",
  "suggested_post_repair_outcome": "brief text description of what a properly repaired state should look like"
}

Strict Integrity Rules:
1. Do NOT invent confidence percentages.
2. Do NOT claim the photo is verified authentic, recent, or taken on campus.
3. If the photo is blurry, dark, or ambiguous, set validation_status to "Unclear Image" or "Needs Manual Verification".
4. If the photo clearly shows something unrelated (e.g., selfie, meme, blank screenshot), set validation_status to "Irrelevant Image" and is_campus_maintenance_relevant=false.
5. Be concise, practical, and factual.`;

  const base64Data = Buffer.from(imageBuffer).toString('base64');
  const { model, parsed } = await callGemini({
    parts: [
      { text: prompt },
      { inlineData: { mimeType, data: base64Data } }
    ]
  });

  const validationStatus = VALID_VALIDATION_STATUSES.includes(parsed.validation_status)
    ? parsed.validation_status
    : 'Needs Manual Verification';

  const normalizedCategory = [
    'Electricity', 'Water', 'Wi-Fi', 'Computer',
    'Projector', 'Cleanliness', 'Hostel', 'Infrastructure', 'Other'
  ].includes(parsed.category)
    ? parsed.category
    : selectedCategory || 'Other';

  const severity = ['Low', 'Medium', 'High', 'Critical'].includes(parsed.severity) ? parsed.severity : 'Medium';
  const priority = ['Low', 'Medium', 'High', 'Urgent'].includes(parsed.priority) ? parsed.priority : 'Medium';

  const immediate = Array.isArray(parsed.immediate_actions) ? parsed.immediate_actions.slice(0, 6).map(String) : [];
  const permanent = Array.isArray(parsed.permanent_solution) ? parsed.permanent_solution.slice(0, 6).map(String) : [];
  const materials = Array.isArray(parsed.required_materials) ? parsed.required_materials.slice(0, 8).map(String) : [];
  const observation = String(parsed.ai_observation || 'Visual review completed.');
  const dept = String(parsed.recommended_department || 'General Campus Support');
  const issueTitle = String(parsed.issue_title || `${normalizedCategory} Issue Report`).slice(0, 140);

  const textSolutionGuide = [
    `ISSUE DIAGNOSIS: ${issueTitle}`,
    `Category: ${normalizedCategory} | Severity: ${severity} | Priority: ${priority}`,
    `Validation: ${validationStatus}`,
    `Recommended Department: ${dept}`,
    '',
    'WHAT AI SEES IN THE IMAGE:',
    observation,
    '',
    'IMMEDIATE SAFETY & FIRST-AID ACTIONS:',
    ...(immediate.length ? immediate.map((s, i) => `${i + 1}. ${s}`) : ['1. Keep safe distance and alert campus maintenance.']),
    '',
    'STEP-BY-STEP SOLVING IDEAS (RECOMMENDED SOLUTION):',
    ...(permanent.length ? permanent.map((s, i) => `${i + 1}. ${s}`) : ['1. Inspect and repair the affected campus asset safely.']),
    ...(materials.length ? ['', `MATERIALS / RESOURCES NEEDED: ${materials.join(', ')}`] : [])
  ].join('\n');

  return {
    model_used: model,
    issue_title: issueTitle,
    category: normalizedCategory,
    severity,
    priority,
    validation_status: validationStatus,
    validation_reason: String(parsed.validation_reason || 'Submitted for administrator verification.'),
    is_campus_maintenance_relevant: Boolean(parsed.is_campus_maintenance_relevant ?? validationStatus !== 'Irrelevant Image'),
    has_visible_issue_evidence: Boolean(parsed.has_visible_issue_evidence ?? validationStatus === 'Valid Issue Evidence'),
    ai_observation: observation,
    recommended_department: dept,
    immediate_actions: immediate,
    permanent_solution: permanent,
    required_materials: materials,
    text_solution_guide: textSolutionGuide,
    estimated_resolution_time: `AI-generated indicative estimate, subject to administrator verification${parsed.indicative_resolution_timeframe ? ` (${parsed.indicative_resolution_timeframe})` : ''}.`,
    confidence_label: parsed.uncertainty_note
      ? `Uncertainty Note: ${String(parsed.uncertainty_note)}`
      : 'Uncertainty Note: Model probability score not emitted; visual inspection assists human review and is not definitive proof.',
    suggested_outcome_note: parsed.suggested_post_repair_outcome
      ? `AI-Generated Suggested Outcome — Not Actual Resolution Evidence: ${String(parsed.suggested_post_repair_outcome)}`
      : null,
    safeguard_notice:
      'AI analysis assists triage only and does not prove photo origin, recency, or campus authenticity. All unclear cases remain eligible for manual verification.'
  };
}

/**
 * Compares student-uploaded before-image and maintenance-uploaded after-image using Gemini Vision.
 */
export async function verifyBeforeAfterResolution({
  beforeBuffer,
  beforeMime = 'image/webp',
  afterBuffer,
  afterMime = 'image/webp',
  complaint,
  resolutionDescription = ''
}) {
  const parts = [
    {
      text: `You are CampusResolve AI Visual Resolution Verifier.
Compare the maintenance completion photo ("After") against the original complaint context${beforeBuffer ? ' and the "Before" photograph' : ''}.

Complaint Ticket: ${complaint.ticket_number || 'N/A'}
Title: ${complaint.title || ''}
Category: ${complaint.category || ''}
Location: ${complaint.location || ''}
Staff Resolution Description: ${resolutionDescription || 'No summary provided'}

Return STRICT JSON:
{
  "outcome": "Resolution Evidence Looks Consistent | Further Inspection Recommended | Insufficient Visual Evidence",
  "summary": "2-3 sentence factual comparison explaining whether visible evidence aligns with the repair description",
  "remaining_risks": ["any visible unresolved issue or safety check needed"],
  "requires_admin_approval": true
}

Rule: AI verification must NEVER independently declare a real-world repair successful; an authorized administrator must review and confirm.`
    }
  ];

  if (beforeBuffer) {
    parts.push({ text: 'BEFORE IMAGE (Original Complaint):' });
    parts.push({ inlineData: { mimeType: beforeMime, data: Buffer.from(beforeBuffer).toString('base64') } });
  }
  parts.push({ text: 'AFTER IMAGE (Maintenance Completion Photo):' });
  parts.push({ inlineData: { mimeType: afterMime, data: Buffer.from(afterBuffer).toString('base64') } });

  const { model, parsed } = await callGemini({ parts });
  const outcome = VALID_VERIFICATION_OUTCOMES.includes(parsed.outcome)
    ? parsed.outcome
    : 'Further Inspection Recommended';

  return {
    model_used: model,
    outcome,
    summary: String(parsed.summary || 'Visual comparison completed. Authorized administrator review required.'),
    remaining_risks: Array.isArray(parsed.remaining_risks) ? parsed.remaining_risks.slice(0, 5).map(String) : [],
    requires_admin_approval: true,
    verified_at: new Date().toISOString()
  };
}

/**
 * Generates Admin AI Command Center insights, clusters, and structured resolution report drafts.
 */
export async function generateCommandCenterInsights({ complaints = [], departments = [] }) {
  if (!isGeminiConfigured() || complaints.length === 0) {
    return null;
  }

  const compact = complaints.slice(0, 40).map((c) => ({
    id: c.id,
    ticket_number: c.ticket_number,
    title: c.title,
    category: c.category,
    location: c.location,
    urgency: c.urgency,
    status: c.status,
    created_at: c.created_at
  }));

  const deptList = departments.map((d) => ({ id: d.id, code: d.code, name: d.name, sla_hours: d.sla_hours }));

  const prompt = `You are CampusResolve AI Operations Strategist advising Campus Administrators.
Analyze these real campus complaints and departments (never invent fake tickets or IDs).

Departments: ${JSON.stringify(deptList)}
Complaints: ${JSON.stringify(compact)}

Return STRICT JSON:
{
  "executive_summary": "2-3 sentence overview of active campus operational priorities",
  "recommendations": [
    {
      "recommendation_type": "SIMILAR_CLUSTER | HOTSPOT_ALERT | DEPARTMENT_ROUTING | PRIORITY_ESCALATION | PREVENTIVE_MAINTENANCE",
      "title": "short action title",
      "summary": "actionable insight referencing exact locations/ticket numbers from the input data",
      "hotspot_location": "location string or null",
      "recommended_priority": "LOW | MEDIUM | HIGH | CRITICAL",
      "recommended_department_code": "department code from Departments list or null",
      "related_complaint_ids": ["uuid from input complaints only"]
    }
  ],
  "suggested_solutions": [
    {
      "ticket_number": "CMP-...",
      "recommended_department": "department name",
      "suggested_action": "1-2 sentence practical engineering/maintenance recommendation"
    }
  ]
}`;

  const { model, parsed } = await callGemini({ parts: [{ text: prompt }] });
  return { model_used: model, ...parsed };
}

export async function draftAdminResolutionReport({ complaint, resolutionNotes = '' }) {
  if (!isGeminiConfigured()) {
    throw Object.assign(new Error('GEMINI_API_KEY is not configured.'), { statusCode: 503 });
  }

  const prompt = `Draft a structured campus maintenance Resolution Report for an administrator to review and edit.
Ticket: ${complaint.ticket_number}
Title: ${complaint.title}
Category: ${complaint.category}
Location: ${complaint.location}
Description: ${complaint.description}
Admin/Staff Notes: ${resolutionNotes || complaint.resolution_notes || 'Pending final notes'}

Return STRICT JSON:
{
  "root_cause": "concise technical root cause assessment",
  "actions_taken": "clear summary of repair/resolution actions",
  "preventive_measures": "recommended preventive checks to avoid recurrence",
  "resolution_summary": "2 sentence student-friendly summary suitable for resolution notification"
}`;

  const { model, parsed } = await callGemini({ parts: [{ text: prompt }] });
  return { model_used: model, ...parsed };
}
