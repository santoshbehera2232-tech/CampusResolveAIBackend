import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');

dotenv.config({ path: path.join(ROOT_DIR, '.env') });

export const config = {
  rootDir: ROOT_DIR,
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT || 3000),
  appBaseUrl: (process.env.APP_BASE_URL || 'http://localhost:3000').replace(/\/+$/, ''),
  frontendOrigin: process.env.FRONTEND_ORIGIN || 'http://localhost:3000',

  supabaseUrl: process.env.SUPABASE_URL || '',
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY || '',
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',

  geminiApiKey: process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite',

  adkServiceUrl: (process.env.ADK_SERVICE_URL || 'http://127.0.0.1:8001').replace(/\/+$/, ''),
  adkInternalSecret: process.env.ADK_INTERNAL_SECRET || 'dev-internal-adk-secret-change-me',

  brevo: {
    transport: (process.env.BREVO_TRANSPORT || 'api').toLowerCase(),
    apiKey: process.env.BREVO_API_KEY || '',
    apiBaseUrl: (process.env.BREVO_API_BASE_URL || 'https://api.brevo.com/v3').replace(/\/+$/, ''),
    senderName: process.env.BREVO_SENDER_NAME || 'CampusResolve AI',
    senderEmail: process.env.BREVO_SENDER_EMAIL || 'notifications@campusresolve.local',
    replyToEmail: process.env.BREVO_REPLY_TO_EMAIL || process.env.BREVO_SENDER_EMAIL || 'support@campusresolve.local',
    defaultLanguage: process.env.BREVO_DEFAULT_LANGUAGE || 'en',
    alertAdminEmail: process.env.BREVO_ALERT_ADMIN_EMAIL || '',
    smtpHost: process.env.SMTP_HOST || 'smtp-relay.brevo.com',
    smtpPort: Number(process.env.SMTP_PORT || 587),
    smtpSecure: process.env.SMTP_SECURE === 'true' && Number(process.env.SMTP_PORT || 587) === 465,
    smtpUser: process.env.SMTP_USER || '',
    smtpKey: process.env.SMTP_KEY || '',
    smtpFromName: process.env.SMTP_FROM_NAME || process.env.BREVO_SENDER_NAME || 'CampusResolve AI',
    smtpFromEmail: process.env.SMTP_FROM_EMAIL || process.env.BREVO_SENDER_EMAIL || 'notifications@campusresolve.local',
    webhookSecret: process.env.BREVO_WEBHOOK_SECRET || '',
    webhookHeader: (process.env.BREVO_WEBHOOK_HEADER || 'X-Brevo-Webhook-Secret').toLowerCase()
  },

  sms: {
    provider: (process.env.SMS_PROVIDER || 'brevo').toLowerCase(),
    brevoSender: process.env.BREVO_SMS_SENDER || '',
    brevoTag: process.env.BREVO_SMS_TAG || 'campusresolve',
    twilioAccountSid: process.env.TWILIO_ACCOUNT_SID || '',
    twilioAuthToken: process.env.TWILIO_AUTH_TOKEN || '',
    twilioPhoneNumber: process.env.TWILIO_PHONE_NUMBER || '',
    defaultCountryCode: process.env.SMS_DEFAULT_COUNTRY_CODE || '+91'
  },

  seo: {
    googleSiteVerification: process.env.GOOGLE_SITE_VERIFICATION || ''
  }
};

export function isSupabaseConfigured() {
  return Boolean(
    config.supabaseUrl &&
    config.supabaseAnonKey &&
    config.supabaseServiceRoleKey &&
    !config.supabaseUrl.includes('your-project-ref')
  );
}

export function isGeminiConfigured() {
  return Boolean(config.geminiApiKey && !config.geminiApiKey.includes('your-gemini'));
}

export function isBrevoApiConfigured() {
  return Boolean(config.brevo.apiKey && !config.brevo.apiKey.includes('your-brevo'));
}

export function isBrevoSmtpConfigured() {
  return Boolean(
    config.brevo.smtpHost &&
    config.brevo.smtpUser &&
    config.brevo.smtpKey &&
    !config.brevo.smtpKey.includes('your-brevo')
  );
}

export function isBrevoSmsConfigured() {
  return Boolean(
    isBrevoApiConfigured() &&
    config.sms.brevoSender &&
    !config.sms.brevoSender.includes('your-sms')
  );
}

export function isTwilioSmsConfigured() {
  return Boolean(
    config.sms.twilioAccountSid &&
    config.sms.twilioAuthToken &&
    config.sms.twilioPhoneNumber
  );
}

export function isSmsConfigured() {
  return isBrevoSmsConfigured() || isTwilioSmsConfigured();
}
