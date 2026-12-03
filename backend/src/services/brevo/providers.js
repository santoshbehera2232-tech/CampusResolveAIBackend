import nodemailer from 'nodemailer';
import {
  config,
  isBrevoApiConfigured,
  isBrevoSmsConfigured,
  isBrevoSmtpConfigured,
  isTwilioSmsConfigured
} from '../../config.js';

export class NotificationProviderError extends Error {
  constructor(message, { permanent = false, statusCode = 500, uncertainTimeout = false } = {}) {
    super(message);
    this.name = 'NotificationProviderError';
    this.permanent = permanent;
    this.statusCode = statusCode;
    this.uncertainTimeout = uncertainTimeout;
  }
}

export function normalizePhoneNumber(rawPhone, defaultCountryCode = config.sms.defaultCountryCode || '+91') {
  if (!rawPhone) return '';
  const cleaned = String(rawPhone).replace(/[\s()-]/g, '').trim();
  if (!cleaned) return '';
  if (cleaned.startsWith('+')) {
    return /^\+[1-9]\d{7,14}$/.test(cleaned) ? cleaned : '';
  }
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length === 10) {
    const cc = defaultCountryCode.startsWith('+') ? defaultCountryCode : `+${defaultCountryCode}`;
    return `${cc}${digits}`;
  }
  if (/^[1-9]\d{8,14}$/.test(digits)) {
    return `+${digits}`;
  }
  return '';
}

export class BrevoApiProvider {
  constructor() {
    this.name = 'brevo_api';
  }

  isConfigured() {
    return isBrevoApiConfigured();
  }

  async send({ toEmail, toName, subject, htmlContent, textContent, headers = {} }) {
    if (!this.isConfigured()) {
      throw new NotificationProviderError('Brevo API key is not configured on server.', {
        permanent: true,
        statusCode: 503
      });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);

    try {
      const response = await fetch(`${config.brevo.apiBaseUrl}/smtp/email`, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'api-key': config.brevo.apiKey
        },
        body: JSON.stringify({
          sender: {
            name: config.brevo.senderName,
            email: config.brevo.senderEmail
          },
          replyTo: {
            email: config.brevo.replyToEmail,
            name: config.brevo.senderName
          },
          to: [
            {
              email: toEmail,
              name: toName || toEmail
            }
          ],
          subject,
          htmlContent,
          textContent,
          headers
        }),
        signal: controller.signal
      });

      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        const permanent = response.status >= 400 && response.status < 500 && response.status !== 429;
        throw new NotificationProviderError(
          `Brevo API error ${response.status}: ${body.message || response.statusText}`,
          { permanent, statusCode: response.status }
        );
      }

      return {
        provider: this.name,
        messageId: body.messageId || null
      };
    } catch (err) {
      if (err instanceof NotificationProviderError) throw err;
      const isTimeout = err.name === 'AbortError';
      throw new NotificationProviderError(
        isTimeout ? 'Brevo API request timed out (reconcile before retry)' : `Brevo API transport failure: ${err.message}`,
        { permanent: false, statusCode: 504, uncertainTimeout: isTimeout }
      );
    } finally {
      clearTimeout(timeout);
    }
  }
}

export class BrevoSmtpProvider {
  constructor() {
    this.name = 'brevo_smtp';
    this._transporter = null;
  }

  isConfigured() {
    return isBrevoSmtpConfigured();
  }

  getTransporter() {
    if (!this._transporter) {
      this._transporter = nodemailer.createTransport({
        host: config.brevo.smtpHost,
        port: config.brevo.smtpPort,
        secure: config.brevo.smtpSecure,
        requireTLS: !config.brevo.smtpSecure,
        auth: {
          user: config.brevo.smtpUser,
          pass: config.brevo.smtpKey
        },
        tls: {
          rejectUnauthorized: true,
          minVersion: 'TLSv1.2'
        },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 12000
      });
    }
    return this._transporter;
  }

  async send({ toEmail, toName, subject, htmlContent, textContent, headers = {} }) {
    if (!this.isConfigured()) {
      throw new NotificationProviderError('Brevo SMTP credentials are not configured on server.', {
        permanent: true,
        statusCode: 503
      });
    }

    try {
      const transporter = this.getTransporter();
      const info = await transporter.sendMail({
        from: `"${config.brevo.smtpFromName}" <${config.brevo.smtpFromEmail}>`,
        replyTo: config.brevo.replyToEmail,
        to: toName ? `"${toName.replace(/"/g, '')}" <${toEmail}>` : toEmail,
        subject,
        html: htmlContent,
        text: textContent,
        headers
      });

      return {
        provider: this.name,
        messageId: info.messageId || null
      };
    } catch (err) {
      const responseCode = err.responseCode || 0;
      const permanent =
        responseCode >= 500 && responseCode < 600 && responseCode !== 550
          ? false
          : responseCode === 535 || responseCode === 550 || responseCode === 553;
      const uncertainTimeout = err.code === 'ETIMEDOUT' || err.code === 'ESOCKETTIMEDOUT';
      throw new NotificationProviderError(
        `Brevo SMTP failure: ${err.message}`,
        { permanent, statusCode: responseCode || 500, uncertainTimeout }
      );
    }
  }
}

export class BrevoSmsProvider {
  constructor() {
    this.name = 'brevo_sms';
  }

  isConfigured() {
    return isBrevoSmsConfigured();
  }

  async sendSms({ toPhone, content, tag = config.sms.brevoTag }) {
    if (!this.isConfigured()) {
      throw new NotificationProviderError('Brevo SMS credentials (BREVO_SMS_SENDER / BREVO_API_KEY) are not configured.', {
        permanent: true,
        statusCode: 503
      });
    }

    const recipient = normalizePhoneNumber(toPhone);
    if (!recipient) {
      throw new NotificationProviderError(`Invalid recipient phone number: "${toPhone}"`, {
        permanent: true,
        statusCode: 400
      });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);

    try {
      const response = await fetch(`${config.brevo.apiBaseUrl}/transactionalSMS/sms`, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'api-key': config.brevo.apiKey
        },
        body: JSON.stringify({
          sender: config.sms.brevoSender.slice(0, 11),
          recipient,
          content: String(content).slice(0, 320),
          type: 'transactional',
          tag
        }),
        signal: controller.signal
      });

      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        const permanent = response.status >= 400 && response.status < 500 && response.status !== 429;
        throw new NotificationProviderError(
          `Brevo SMS error ${response.status}: ${body.message || response.statusText}`,
          { permanent, statusCode: response.status }
        );
      }

      return {
        provider: this.name,
        messageId: body.messageId ? String(body.messageId) : body.reference || null
      };
    } catch (err) {
      if (err instanceof NotificationProviderError) throw err;
      const isTimeout = err.name === 'AbortError';
      throw new NotificationProviderError(
        isTimeout ? 'Brevo SMS request timed out' : `Brevo SMS transport failure: ${err.message}`,
        { permanent: false, statusCode: 504, uncertainTimeout: isTimeout }
      );
    } finally {
      clearTimeout(timeout);
    }
  }
}

export class TwilioSmsProvider {
  constructor() {
    this.name = 'twilio_sms';
  }

  isConfigured() {
    return isTwilioSmsConfigured();
  }

  async sendSms({ toPhone, content }) {
    if (!this.isConfigured()) {
      throw new NotificationProviderError('Twilio SMS credentials are not configured.', {
        permanent: true,
        statusCode: 503
      });
    }

    const recipient = normalizePhoneNumber(toPhone);
    if (!recipient) {
      throw new NotificationProviderError(`Invalid recipient phone number: "${toPhone}"`, {
        permanent: true,
        statusCode: 400
      });
    }

    const sid = config.sms.twilioAccountSid;
    const token = config.sms.twilioAuthToken;
    const auth = Buffer.from(`${sid}:${token}`).toString('base64');
    const formBody = new URLSearchParams({
      To: recipient,
      From: config.sms.twilioPhoneNumber,
      Body: String(content).slice(0, 320)
    });

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);

    try {
      const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: formBody.toString(),
        signal: controller.signal
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        const permanent = response.status >= 400 && response.status < 500 && response.status !== 429;
        throw new NotificationProviderError(
          `Twilio SMS error ${response.status}: ${body.message || response.statusText}`,
          { permanent, statusCode: response.status }
        );
      }
      return {
        provider: this.name,
        messageId: body.sid || null
      };
    } catch (err) {
      if (err instanceof NotificationProviderError) throw err;
      const isTimeout = err.name === 'AbortError';
      throw new NotificationProviderError(
        isTimeout ? 'Twilio SMS request timed out' : `Twilio SMS transport failure: ${err.message}`,
        { permanent: false, statusCode: 504, uncertainTimeout: isTimeout }
      );
    } finally {
      clearTimeout(timeout);
    }
  }
}

export function selectNotificationProvider() {
  const api = new BrevoApiProvider();
  const smtp = new BrevoSmtpProvider();

  if (config.brevo.transport === 'smtp') {
    return smtp.isConfigured() ? smtp : api;
  }
  return api.isConfigured() ? api : smtp;
}

export function selectSmsProvider() {
  const brevoSms = new BrevoSmsProvider();
  const twilioSms = new TwilioSmsProvider();
  if (config.sms.provider === 'twilio') {
    return twilioSms.isConfigured() ? twilioSms : brevoSms;
  }
  return brevoSms.isConfigured() ? brevoSms : twilioSms;
}
