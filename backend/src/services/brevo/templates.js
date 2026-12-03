export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const LABELS = {
  en: {
    ticketId: 'Ticket ID',
    title: 'Title',
    category: 'Category',
    location: 'Location',
    status: 'Status',
    department: 'Department',
    updatedAt: 'Updated',
    viewTicket: 'View Ticket Status',
    mandatoryFooter: 'This is an essential service notification from CampusResolve AI regarding your campus support ticket.',
    prefFooter: 'Manage notification preferences in your CampusResolve AI profile settings.'
  },
  hi: {
    ticketId: 'टिकट आईडी',
    title: 'शीर्षक',
    category: 'श्रेणी',
    location: 'स्थान',
    status: 'स्थिति',
    department: 'विभाग',
    updatedAt: 'अपडेट समय',
    viewTicket: 'टिकट स्थिति देखें',
    mandatoryFooter: 'यह आपके कैंपस सहायता टिकट के संबंध में CampusResolve AI की आवश्यक सेवा सूचना है।',
    prefFooter: 'आप अपनी CampusResolve AI प्रोफ़ाइल सेटिंग्स में सूचना प्राथमिकताएं प्रबंधित कर सकते हैं।'
  },
  or: {
    ticketId: 'ଟିକେଟ୍ ଆଇଡି',
    title: 'ଶୀର୍ଷକ',
    category: 'ବର୍ଗ',
    location: 'ସ୍ଥାନ',
    status: 'ସ୍ଥିତି',
    department: 'ବିଭାଗ',
    updatedAt: 'ଅପଡେଟ୍ ସମୟ',
    viewTicket: 'ଟିକେଟ୍ ସ୍ଥିତି ଦେଖନ୍ତୁ',
    mandatoryFooter: 'ଏହା ଆପଣଙ୍କ କ୍ୟାମ୍ପସ୍ ସହାୟତା ଟିକେଟ୍ ସମ୍ପର୍କରେ CampusResolve AI ର ଏକ ଅତ୍ୟାବଶ୍ୟକ ସେବା ସୂଚନା ଅଟେ।',
    prefFooter: 'ଆପଣଙ୍କ CampusResolve AI ପ୍ରୋଫାଇଲ୍ ସେଟିଂସ୍ ରେ ସୂଚନା ପସନ୍ଦ ପରିଚାଳନା କରନ୍ତୁ।'
  }
};

const EVENT_COPY = {
  complaint_submitted: {
    en: {
      subject: (d) => `[${d.ticketNumber}] Complaint Received — ${d.title}`,
      heading: 'Your campus complaint has been received',
      body: 'Our AI triage pipeline has started reviewing your request, checking for related campus issues, and preparing a department routing proposal for administrator approval.',
      mandatory: true
    },
    hi: {
      subject: (d) => `[${d.ticketNumber}] शिकायत प्राप्त हुई — ${d.title}`,
      heading: 'आपकी कैंपस शिकायत प्राप्त हो गई है',
      body: 'हमारी AI प्रणाली ने आपकी शिकायत की समीक्षा शुरू कर दी है और व्यवस्थापक अनुमोदन के लिए समाधान प्रस्ताव तैयार कर रही है।',
      mandatory: true
    },
    or: {
      subject: (d) => `[${d.ticketNumber}] ଅଭିଯୋଗ ଗ୍ରହଣ କରାଗଲା — ${d.title}`,
      heading: 'ଆପଣଙ୍କ କ୍ୟାମ୍ପସ୍ ଅଭିଯୋଗ ଗ୍ରହଣ କରାଯାଇଛି',
      body: 'ଆମର AI ପ୍ରଣାଳୀ ଆପଣଙ୍କ ଅଭିଯୋଗର ସମୀକ୍ଷା ଆରମ୍ଭ କରିଛି ଏବଂ ପ୍ରଶାସକଙ୍କ ଅନୁମୋଦନ ପାଇଁ ବିଭାଗୀୟ ପ୍ରସ୍ତାବ ପ୍ରସ୍ତୁତ କରୁଛି।',
      mandatory: true
    }
  },
  possible_duplicate: {
    en: {
      subject: (d) => `[${d.ticketNumber}] Related Existing Ticket Identified`,
      heading: 'Possible duplicate issue detected',
      body: (d) => `Our investigation agent found an active related campus ticket (${d.relatedTicketNumber || 'Existing Issue'}). Your report has been linked so the team can resolve it without creating duplicate work.`,
      mandatory: true
    },
    hi: {
      subject: (d) => `[${d.ticketNumber}] संबंधित मौजूदा टिकट मिला`,
      heading: 'संभावित डुप्लिकेट समस्या की पहचान',
      body: (d) => `हमारी जांच में एक सक्रिय संबंधित टिकट (${d.relatedTicketNumber || 'मौजूदा समस्या'}) मिला है। आपकी रिपोर्ट को उससे जोड़ दिया गया है।`,
      mandatory: true
    },
    or: {
      subject: (d) => `[${d.ticketNumber}] ସମ୍ପର୍କିତ ବିଦ୍ୟମାନ ଟିକେଟ୍ ଚିହ୍ନଟ`,
      heading: 'ସମ୍ଭାବ୍ୟ ଡୁପ୍ଲିକେଟ୍ ଅଭିଯୋଗ ଚିହ୍ନଟ ହୋଇଛି',
      body: (d) => `ଆମର ଅନୁସନ୍ଧାନରେ ଏକ ସକ୍ରିୟ ସମ୍ପର୍କିତ ଟିକେଟ୍ (${d.relatedTicketNumber || 'ବିଦ୍ୟମାନ ସମସ୍ୟା'}) ମିଳିଛି।`,
      mandatory: true
    }
  },
  admin_approval_required: {
    en: {
      subject: (d) => `[Action Required] Approval Needed for ${d.ticketNumber}`,
      heading: 'Administrator approval required',
      body: 'The Google ADK workflow has completed understanding, duplicate investigation, and resolution planning. Please review and approve, modify, or reject the proposed department assignment.',
      mandatory: true
    },
    hi: {
      subject: (d) => `[कार्रवाई आवश्यक] ${d.ticketNumber} के लिए अनुमोदन आवश्यक`,
      heading: 'प्रशासक अनुमोदन आवश्यक है',
      body: 'Google ADK वर्कफ़्लो ने जांच और समाधान योजना पूरी कर ली है। कृपया प्रस्तावित विभाग आवंटन की समीक्षा करें।',
      mandatory: true
    },
    or: {
      subject: (d) => `[କାର୍ଯ୍ୟାନୁଷ୍ଠାନ ଆବଶ୍ୟକ] ${d.ticketNumber} ପାଇଁ ଅନୁମୋଦନ ଦରକାର`,
      heading: 'ପ୍ରଶାସକଙ୍କ ଅନୁମୋଦନ ଆବଶ୍ୟକ',
      body: 'Google ADK କାର୍ଯ୍ୟପ୍ରଣାଳୀ ଅନୁସନ୍ଧାନ ଏବଂ ସମାଧାନ ଯୋଜନା ସମ୍ପୂର୍ଣ୍ଣ କରିଛି। ଦୟାକରି ପ୍ରସ୍ତାବିତ ବିଭାଗ ଆବଣ୍ଟନ ସମୀକ୍ଷା କରନ୍ତୁ।',
      mandatory: true
    }
  },
  assignment_approved: {
    en: {
      subject: (d) => `[${d.ticketNumber}] Ticket Assigned to ${d.departmentName || 'Campus Team'}`,
      heading: 'Assignment approved and ticket created',
      body: 'An administrator has approved the resolution plan and assigned your ticket to the responsible campus department.',
      mandatory: true
    },
    hi: {
      subject: (d) => `[${d.ticketNumber}] टिकट ${d.departmentName || 'कैंपस टीम'} को सौंपा गया`,
      heading: 'आवंटन स्वीकृत और टिकट बनाया गया',
      body: 'प्रशासक ने समाधान योजना को मंजूरी दे दी है और आपका टिकट संबंधित विभाग को सौंप दिया गया है।',
      mandatory: true
    },
    or: {
      subject: (d) => `[${d.ticketNumber}] ଟିକେଟ୍ ${d.departmentName || 'ବିଭାଗ'} କୁ ଆବଣ୍ଟିତ`,
      heading: 'ଆବଣ୍ଟନ ଅନୁମୋଦିତ ଏବଂ ଟିକେଟ୍ ସୃଷ୍ଟି ହେଲା',
      body: 'ପ୍ରଶାସକ ସମାଧାନ ଯୋଜନାକୁ ଅନୁମୋଦନ କରିଛନ୍ତି ଏବଂ ଆପଣଙ୍କ ଟିକେଟ୍ ସମ୍ପୃକ୍ତ ବିଭାଗକୁ ଦିଆଯାଇଛି।',
      mandatory: true
    }
  },
  assignment_rejected: {
    en: {
      subject: (d) => `[${d.ticketNumber}] Assignment Returned / Rejected by Admin`,
      heading: 'Complaint assignment requires revision or was rejected',
      body: (d) => `An administrator reviewed this proposal and returned/rejected the assignment.${d.note ? ` Reason: ${d.note}` : ''}`,
      mandatory: true
    },
    hi: {
      subject: (d) => `[${d.ticketNumber}] आवंटन अस्वीकृत / संशोधन हेतु वापस`,
      heading: 'शिकायत आवंटन अस्वीकृत या संशोधित किया गया',
      body: (d) => `प्रशासक ने इस प्रस्ताव की समीक्षा की और इसे अस्वीकार/संशोधन हेतु वापस किया।${d.note ? ` कारण: ${d.note}` : ''}`,
      mandatory: true
    },
    or: {
      subject: (d) => `[${d.ticketNumber}] ଆବଣ୍ଟନ ପ୍ରତ୍ୟାଖ୍ୟାନ / ସଂଶୋଧନ ପାଇଁ ଫେରସ୍ତ`,
      heading: 'ଅଭିଯୋଗ ଆବଣ୍ଟନ ପ୍ରତ୍ୟାଖ୍ୟାନ ହୋଇଛି',
      body: (d) => `ପ୍ରଶାସକ ଏହି ପ୍ରସ୍ତାବକୁ ସମୀକ୍ଷା କରି ପ୍ରତ୍ୟାଖ୍ୟାନ କରିଛନ୍ତି।${d.note ? ` କାରଣ: ${d.note}` : ''}`,
      mandatory: true
    }
  },
  department_changed: {
    en: {
      subject: (d) => `[${d.ticketNumber}] Department Reassigned to ${d.departmentName}`,
      heading: 'Assigned department updated',
      body: 'An administrator updated the assigned department handling your campus ticket.',
      mandatory: true
    },
    hi: {
      subject: (d) => `[${d.ticketNumber}] विभाग बदलकर ${d.departmentName} किया गया`,
      heading: 'सौंपा गया विभाग अपडेट हुआ',
      body: 'प्रशासक ने आपके टिकट को संभालने वाला विभाग अपडेट किया है।',
      mandatory: true
    },
    or: {
      subject: (d) => `[${d.ticketNumber}] ବିଭାଗ ${d.departmentName} କୁ ପରିବର୍ତ୍ତିତ`,
      heading: 'ଆବଣ୍ଟିତ ବିଭାଗ ଅପଡେଟ୍ ହୋଇଛି',
      body: 'ପ୍ରଶାସକ ଆପଣଙ୍କ ଟିକେଟ୍ ପରିଚାଳନା କରୁଥିବା ବିଭାଗ ପରିବର୍ତ୍ତନ କରିଛନ୍ତି।',
      mandatory: true
    }
  },
  status_in_progress: {
    en: {
      subject: () => 'Your Campus Complaint Is Now Being Processed — CampusResolve AI',
      heading: 'Your Campus Complaint Is Now Being Processed',
      body: (d) =>
        `Hello ${d.studentName || 'Student'},\n\nYour complaint has been reviewed and our campus administration has started working on it. Our team is working to resolve your issue as soon as possible. You can track your complaint through your CampusResolve AI dashboard.`,
      mandatory: true
    },
    hi: {
      subject: (d) => `[${d.ticketNumber}] आपकी शिकायत पर कार्य प्रगति पर है — CampusResolve AI`,
      heading: 'समाधान कार्य अब प्रगति पर है',
      body: (d) => `नमस्ते ${d.studentName || 'छात्र'}, आपकी शिकायत की समीक्षा कर ली गई है और कैंपस प्रशासन ने इस पर कार्य शुरू कर दिया है।`,
      mandatory: true
    },
    or: {
      subject: (d) => `[${d.ticketNumber}] ଆପଣଙ୍କ ଅଭିଯୋଗ ଉପରେ କାର୍ଯ୍ୟ ଚାଲୁଅଛି — CampusResolve AI`,
      heading: 'ସମାଧାନ କାର୍ଯ୍ୟ ବର୍ତ୍ତମାନ ଚାଲୁଅଛି',
      body: (d) => `ନମସ୍କାର ${d.studentName || 'ଛାତ୍ର'}, ଆପଣଙ୍କ ଅଭିଯୋଗର ସମୀକ୍ଷା କରାଯାଇଛି ଏବଂ କ୍ୟାମ୍ପସ୍ ପ୍ରଶାସନ କାର୍ଯ୍ୟ ଆରମ୍ଭ କରିଛନ୍ତି।`,
      mandatory: true
    }
  },
  complaint_resolved: {
    en: {
      subject: () => 'Your Campus Complaint Has Been Successfully Resolved!',
      heading: 'Your Campus Complaint Has Been Successfully Resolved',
      body: (d) =>
        `Hello ${d.studentName || 'Student'},\n\nGood news! Your reported campus issue has been successfully resolved.${d.note ? ` Resolution Summary: ${d.note}` : ''}\n\nThank you for helping us improve our campus. Please visit your dashboard to review the resolution and provide feedback.`,
      mandatory: true
    },
    hi: {
      subject: (d) => `[${d.ticketNumber}] शिकायत का समाधान हो गया — ${d.title}`,
      heading: 'आपकी कैंपस शिकायत का समाधान हो गया है',
      body: (d) => `नमस्ते ${d.studentName || 'छात्र'}, आपकी समस्या को RESOLVED के रूप में चिह्नित किया गया है।${d.note ? ` समाधान विवरण: ${d.note}` : ''}`,
      mandatory: true
    },
    or: {
      subject: (d) => `[${d.ticketNumber}] ଅଭିଯୋଗ ସମାଧାନ ହେଲା — ${d.title}`,
      heading: 'ଆପଣଙ୍କ କ୍ୟାମ୍ପସ୍ ଅଭିଯୋଗ ସମାଧାନ ହୋଇଛି',
      body: (d) => `ନମସ୍କାର ${d.studentName || 'ଛାତ୍ର'}, ଆପଣଙ୍କ ସମସ୍ୟାକୁ RESOLVED ଭାବେ ଚିହ୍ନିତ କରାଯାଇଛି।${d.note ? ` ସମାଧାନ ବିବରଣୀ: ${d.note}` : ''}`,
      mandatory: true
    }
  },
  follow_up_reminder: {
    en: {
      subject: (d) => `[Follow-up Reminder] ${d.ticketNumber} Remains Unresolved`,
      heading: 'Scheduled follow-up reminder',
      body: 'The ADK Follow-up Agent flagged this ticket for a scheduled progress check because it remains open past its follow-up interval.',
      mandatory: false
    },
    hi: {
      subject: (d) => `[अनुस्मारक] ${d.ticketNumber} अभी भी अनसुलझा है`,
      heading: 'निर्धारित फ़ॉलो-अप अनुस्मारक',
      body: 'ADK फ़ॉलो-अप एजेंट ने इस टिकट को प्रगति जांच के लिए चिह्नित किया है।',
      mandatory: false
    },
    or: {
      subject: (d) => `[ଫଲୋ-ଅପ୍ ସ୍ମାରକ] ${d.ticketNumber} ଏପର୍ଯ୍ୟନ୍ତ ସମାଧାନ ହୋଇନାହିଁ`,
      heading: 'ନିର୍ଦ୍ଧାରିତ ଫଲୋ-ଅପ୍ ସ୍ମାରକ',
      body: 'ADK ଫଲୋ-ଅପ୍ ଏଜେଣ୍ଟ୍ ଏହି ଟିକେଟ୍ ର ପ୍ରଗତି ଯାଞ୍ଚ ପାଇଁ ସ୍ମାରକ ସୃଷ୍ଟି କରିଛି।',
      mandatory: false
    }
  },
  progress_update: {
    en: {
      subject: (d) => `[${d.ticketNumber}] Progress Update from Campus Administration`,
      heading: 'New progress update on your complaint',
      body: (d) => d.note || 'An administrator has posted a new progress update on your campus ticket.',
      mandatory: true
    },
    hi: {
      subject: (d) => `[${d.ticketNumber}] प्रगति अपडेट`,
      heading: 'आपकी शिकायत पर नया प्रगति अपडेट',
      body: (d) => d.note || 'प्रशासक ने आपकी शिकायत पर एक नया प्रगति अपडेट पोस्ट किया है।',
      mandatory: true
    },
    or: {
      subject: (d) => `[${d.ticketNumber}] ପ୍ରଗତି ଅପଡେଟ୍`,
      heading: 'ଆପଣଙ୍କ ଅଭିଯୋଗ ଉପରେ ନୂଆ ପ୍ରଗତି ଅପଡେଟ୍',
      body: (d) => d.note || 'ପ୍ରଶାସକ ଆପଣଙ୍କ ଅଭିଯୋଗ ଉପରେ ଏକ ନୂଆ ପ୍ରଗତି ଅପଡେଟ୍ ପୋଷ୍ଟ କରିଛନ୍ତି।',
      mandatory: true
    }
  },
  info_requested: {
    en: {
      subject: (d) => `[Action Needed] Additional Information Requested for ${d.ticketNumber}`,
      heading: 'Administrator requested additional details',
      body: (d) => `Please review the request from our campus team: ${d.note || 'Additional details are needed to proceed.'}`,
      mandatory: true
    },
    hi: {
      subject: (d) => `[जानकारी आवश्यक] ${d.ticketNumber} के लिए अतिरिक्त विवरण`,
      heading: 'प्रशासक ने अतिरिक्त जानकारी मांगी है',
      body: (d) => `कृपया टीम का अनुरोध देखें: ${d.note || 'आगे बढ़ने के लिए अतिरिक्त जानकारी आवश्यक है।'}`,
      mandatory: true
    },
    or: {
      subject: (d) => `[ସୂଚନା ଆବଶ୍ୟକ] ${d.ticketNumber} ପାଇଁ ଅତିରିକ୍ତ ବିବରଣୀ`,
      heading: 'ପ୍ରଶାସକ ଅତିରିକ୍ତ ସୂଚନା ମାଗିଛନ୍ତି',
      body: (d) => `ଦୟାକରି ଅନୁରୋଧ ଦେଖନ୍ତୁ: ${d.note || 'ଆଗକୁ ବଢ଼ିବା ପାଇଁ ଅତିରିକ୍ତ ସୂଚନା ଆବଶ୍ୟକ।'}`,
      mandatory: true
    }
  },
  overdue_alert: {
    en: {
      subject: (d) => `[OVERDUE ESCALATION] ${d.ticketNumber} Exceeded SLA Deadline`,
      heading: 'Overdue complaint SLA escalation',
      body: 'The ADK Follow-up Agent detected that this assigned ticket has exceeded its target SLA deadline and requires immediate administrator attention.',
      mandatory: true
    }
  },
  complaint_reopened: {
    en: {
      subject: (d) => `[${d.ticketNumber}] Ticket Reopened for Further Review`,
      heading: 'Complaint reopened',
      body: (d) => `This complaint has been reopened.${d.note ? ` Note: ${d.note}` : ''}`,
      mandatory: true
    }
  },
  email_delivery_failed: {
    en: {
      subject: (d) => `[Operational Alert] Email Delivery Failed (${d.failedCommand || 'Notification'})`,
      heading: 'Transactional email delivery alert',
      body: (d) => `An outbound notification failed delivery. Reference ID: ${d.failedNotificationId || 'N/A'}. Error: ${d.note || 'Provider failure'}. Inspect the Admin Notification Console.`,
      mandatory: true
    }
  }
};

export function renderNotificationEmail(eventName, language, data) {
  const lang = ['en', 'hi', 'or'].includes(language) ? language : 'en';
  const labels = LABELS[lang] || LABELS.en;
  const eventMap = EVENT_COPY[eventName] || EVENT_COPY.complaint_submitted;
  const copy = eventMap[lang] || eventMap.en;

  const subjectRaw = typeof copy.subject === 'function' ? copy.subject(data) : copy.subject;
  const bodyRaw = typeof copy.body === 'function' ? copy.body(data) : copy.body;
  const subject = String(subjectRaw).replace(/[\r\n]+/g, ' ').slice(0, 180);

  const ticketNumber = escapeHtml(data.ticketNumber || 'N/A');
  const title = escapeHtml(data.title || 'Campus Support Ticket');
  const category = escapeHtml(data.category || 'General');
  const location = escapeHtml(data.location || 'Campus');
  const status = escapeHtml(data.status || 'OPEN');
  const department = escapeHtml(data.departmentName || 'Pending Assignment');
  const timestamp = escapeHtml(data.timestamp || new Date().toISOString());
  const actionUrl = escapeHtml(data.actionUrl || '');
  const heading = escapeHtml(copy.heading);
  const body = escapeHtml(bodyRaw);
  const footerNote = escapeHtml(copy.mandatory ? labels.mandatoryFooter : labels.prefFooter);

  const htmlContent = `<!doctype html>
<html lang="${lang}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:Inter,Segoe UI,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="background:#2942f0;padding:20px 24px;color:#ffffff;">
              <div style="font-size:13px;letter-spacing:0.06em;text-transform:uppercase;opacity:0.9;">CampusResolve AI</div>
              <h1 style="margin:6px 0 0;font-size:20px;line-height:1.3;font-weight:700;">${heading}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:24px;">
              <p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#334155;">${body}</p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="8" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:13px;">
                <tr><td style="color:#64748b;width:36%;"><strong>${escapeHtml(labels.ticketId)}</strong></td><td style="color:#0f172a;font-weight:600;">${ticketNumber}</td></tr>
                <tr><td style="color:#64748b;"><strong>${escapeHtml(labels.title)}</strong></td><td style="color:#0f172a;">${title}</td></tr>
                <tr><td style="color:#64748b;"><strong>${escapeHtml(labels.category)}</strong></td><td style="color:#0f172a;">${category}</td></tr>
                <tr><td style="color:#64748b;"><strong>${escapeHtml(labels.location)}</strong></td><td style="color:#0f172a;">${location}</td></tr>
                <tr><td style="color:#64748b;"><strong>${escapeHtml(labels.status)}</strong></td><td style="color:#0f172a;font-weight:600;">${status}</td></tr>
                <tr><td style="color:#64748b;"><strong>${escapeHtml(labels.department)}</strong></td><td style="color:#0f172a;">${department}</td></tr>
                <tr><td style="color:#64748b;"><strong>${escapeHtml(labels.updatedAt)}</strong></td><td style="color:#0f172a;">${timestamp}</td></tr>
              </table>
              ${actionUrl ? `<div style="margin-top:22px;"><a href="${actionUrl}" style="display:inline-block;background:#2942f0;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:11px 20px;border-radius:8px;">${escapeHtml(labels.viewTicket)}</a></div>` : ''}
            </td>
          </tr>
          <tr>
            <td style="padding:16px 24px;background:#f1f5f9;font-size:12px;color:#64748b;line-height:1.5;">
              ${footerNote}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textContent = [
    `CampusResolve AI — ${copy.heading}`,
    '',
    bodyRaw,
    '',
    `${labels.ticketId}: ${data.ticketNumber || 'N/A'}`,
    `${labels.title}: ${data.title || 'Campus Support Ticket'}`,
    `${labels.category}: ${data.category || 'General'}`,
    `${labels.location}: ${data.location || 'Campus'}`,
    `${labels.status}: ${data.status || 'OPEN'}`,
    `${labels.department}: ${data.departmentName || 'Pending Assignment'}`,
    `${labels.updatedAt}: ${data.timestamp || new Date().toISOString()}`,
    data.actionUrl ? `${labels.viewTicket}: ${data.actionUrl}` : '',
    '',
    copy.mandatory ? labels.mandatoryFooter : labels.prefFooter
  ]
    .filter(Boolean)
    .join('\n');

  return {
    subject,
    htmlContent,
    textContent,
    isMandatory: Boolean(copy.mandatory)
  };
}

export function renderNotificationSms(eventName, data) {
  const studentName = data.studentName || 'Student';
  const complaintId = data.ticketNumber || data.complaintId || 'N/A';
  const title = data.title || 'your issue';
  const department = data.departmentName || 'Campus Administration';
  const summary = data.note ? ` ${String(data.note).trim()}` : '';

  if (eventName === 'status_in_progress') {
    return `Hello ${studentName}, your complaint #${complaintId} regarding ${title} is now being processed by the ${department} department. Track its progress through CampusResolve AI.`;
  }

  if (eventName === 'complaint_resolved') {
    return `Good news ${studentName}! Your complaint #${complaintId} has been marked RESOLVED.${summary} Thank you for using CampusResolve AI.`;
  }

  return `CampusResolve AI update for ${studentName}: Complaint #${complaintId} (${title}) status is now ${data.status || 'UPDATED'}.`;
}
