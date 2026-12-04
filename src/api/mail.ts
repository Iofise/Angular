import nodemailer from 'nodemailer';

export type SendMail = (to: string, subject: string, text: string) => Promise<void>;

/**
 * Emailurile pleacă prin SMTP_URL (orice furnizor, ex. smtps://user:parola@smtp.exemplu.ro:465).
 * Fără SMTP_URL, linkurile apar doar în consola serverului: bun pentru dezvoltare, nu pentru site-ul public.
 */
export function createMailer(): SendMail {
  const url = process.env['SMTP_URL'];

  if (!url) {
    // Corpul emailurilor conține linkuri de confirmare și resetare: în producție nu ajung în jurnal
    if (process.env['NODE_ENV'] === 'production') {
      console.error('[mail] SMTP_URL lipsește: emailurile nu pleacă, deci nici confirmarea contului, nici resetarea parolei nu funcționează.');
      return async (to, subject) => console.error(`[mail] Netrimis către ${to}: ${subject}`);
    }
    console.warn('[mail] SMTP_URL lipsește: emailurile apar doar în consola serverului.');
    return async (to, subject, text) => console.info(`\n[mail către ${to}] ${subject}\n${text}\n`);
  }

  const transport = nodemailer.createTransport(url);
  const from = process.env['MAIL_FROM'] || 'BookingCabins <rezervari@bookingcabins.ro>';
  return async (to, subject, text) => {
    await transport.sendMail({ from, to, subject, text });
  };
}
