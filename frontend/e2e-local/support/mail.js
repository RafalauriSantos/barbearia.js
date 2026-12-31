// Caixa de e-mail local: o back end envia pela API da Brevo para um servidor HTTP em 127.0.0.1 (backend/test/support/fake-brevo.js).
// O back end sobe antes dos testes, então a porta é fixa; o servidor roda no processo do teste e guarda o que recebe.
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect } from "@playwright/test";

const require = createRequire(import.meta.url);
const { startFakeBrevo } = require(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "backend", "test", "support", "fake-brevo"));

import { FAKE_BREVO_PORT } from "./fake-brevo-url.js";

export const startMailbox = () => startFakeBrevo({ port: FAKE_BREVO_PORT });

export const emailsTo = (mailbox, address) => mailbox.requests.filter((r) => r.body.to.some((t) => t.email === address));

// Espera o e-mail chegar e devolve o código de 6 dígitos do último enviado ao endereço (o do bloco em destaque do modelo).
export async function codeSentTo(mailbox, address, count = 1) {
	await expect.poll(() => emailsTo(mailbox, address).length).toBe(count);
	const last = emailsTo(mailbox, address).at(-1);
	return last.body.htmlContent.match(/letter-spacing:6px[^>]*>\s*(\d{6})\s*</)[1];
}
