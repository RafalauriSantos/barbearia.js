// Onde o back end de teste local entrega os e-mails (servidor fake em 127.0.0.1; ver mail.js).
export const FAKE_BREVO_PORT = Number(process.env.FAKE_BREVO_PORT || 4010);
export const FAKE_BREVO_URL = `http://127.0.0.1:${FAKE_BREVO_PORT}/v3/smtp/email`;
