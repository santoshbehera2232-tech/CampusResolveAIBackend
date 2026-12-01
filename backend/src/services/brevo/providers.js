import nodemailer from 'nodemailer';
import { config, isBrevoApiConfigured, isBrevoSmtpConfigured } from '../../config.js';

export class NotificationProviderError extends Error {
  constructor(message, { permanent = false, statusCode = 500, uncertainTimeout = false } = {}) {
    super(message);
    this.name = 'NotificationProviderError';
    this.permanent = permanent;
    this.statusCode = statusCode;
    this.uncertainTimeout = uncertainTimeout;
  }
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
          'accept': 'application/json',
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
        secure: config.brevo.smtpSecure, // true only for 465; STARTTLS for 587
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
      const permanent = responseCode >= 500 && responseCode < 600 && responseCode !== 550 ? false : responseCode === 535 || responseCode === 550 || responseCode === 553;
      const uncertainTimeout = err.code === 'ETIMEDOUT' || err.code === 'ESOCKETTIMEDOUT';
      throw new NotificationProviderError(
        `Brevo SMTP failure: ${err.message}`,
        { permanent, statusCode: responseCode || 500, uncertainTimeout }
      );
    }
  }
}

export function selectNotificationProvider() {
  const apiProvider = new BrevoApiProvider();
  const smtpProvider = new BrevoSmtpProvider();

  if (config.brevo.transport === 'smtp') {
    if (smtpProvider.isConfigured()) return smtpProvider;
    if (apiProvider.isConfigured()) return apiProvider;
    return smtpProvider;
  }

  if (apiProvider.isConfigured()) return apiProvider;
  if (smtpProvider.isConfigured()) return smtpProvider;
  return apiProvider;
}
