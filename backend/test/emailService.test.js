const t = require("tap");
const path = require("path");
const { execFileSync } = require("child_process");
const { startFakeBrevo } = require("./support/fake-brevo");

// Serviço real; a configuração entra pelo runtimeEnv (prioridade sobre process.env). Nenhum envio sai da máquina:
// BREVO_API_URL aponta a um servidor local e cada teste confere que ele recebeu exatamente os envios feitos.
const emailService = require("../src/services/emailService");

const FROM = "Marque’s Barbearia <no-reply@example.com>";

async function withFakeBrevo(opts, fn) {
	const brevo = await startFakeBrevo(opts);
	try {
		await fn(brevo);
	} finally {
		await brevo.close();
	}
}

const brevoEnv = (brevo, extra = {}) => ({
	EMAIL_PROVIDER: "brevo",
	BREVO_API_KEY: "xkeysib-test",
	BREVO_API_URL: brevo.url,
	EMAIL_FROM: FROM,
	EMAIL_TIMEOUT_MS: "1000",
	...extra,
});

t.test("sendVerificationCodeEmail uses Brevo HTTP API", (t) =>
	withFakeBrevo({}, async (brevo) => {
		const result = await emailService.sendVerificationCodeEmail({
			to: "Rafael <rafael@example.com>",
			code: "123456",
			shopName: "Marque’s Barbearia",
		}, brevoEnv(brevo));

		t.equal(brevo.requests.length, 1, "o servidor local recebeu o único envio");
		const [req] = brevo.requests;
		t.equal(req.path, "/v3/smtp/email");
		t.equal(req.method, "POST");
		t.equal(req.headers["api-key"], "xkeysib-test");
		t.same(req.body.sender, { name: "Marque’s Barbearia", email: "no-reply@example.com" });
		t.same(req.body.to, [{ name: "Rafael", email: "rafael@example.com" }]);
		t.match(req.body.subject, /Codigo de confirmacao/);
		t.match(req.body.htmlContent, /123456/);
		t.notOk(req.body.textContent);
		t.match(result, { messageId: /^fake-/ });
	}),
);

t.test("Brevo errors include response status", (t) =>
	withFakeBrevo({ mode: "error", status: 401, message: "bad key" }, async (brevo) => {
		await t.rejects(
			emailService.sendCustomEmail({ to: "rafael@example.com", subject: "Teste", text: "Mensagem" }, brevoEnv(brevo)),
			/Brevo email API failed with status 401.*bad key/,
		);
		t.equal(brevo.requests.length, 1);
		t.equal(brevo.requests[0].body.textContent, "Mensagem", "texto puro vai em textContent");
	}),
);

t.test("Brevo 5xx errors include response status", (t) =>
	withFakeBrevo({ mode: "error", status: 503, message: "unavailable" }, async (brevo) => {
		await t.rejects(
			emailService.sendCustomEmail({ to: "rafael@example.com", subject: "Teste", text: "Mensagem" }, brevoEnv(brevo)),
			/Brevo email API failed with status 503/,
		);
	}),
);

t.test("provider that never answers fails with the timeout error", (t) =>
	withFakeBrevo({ mode: "hang" }, async (brevo) => {
		await t.rejects(
			emailService.sendCustomEmail({ to: "rafael@example.com", subject: "Teste", text: "Mensagem" }, brevoEnv(brevo, { EMAIL_TIMEOUT_MS: "200" })),
			/Email provider request timed out after 200ms/,
		);
		t.equal(brevo.requests.length, 1, "o pedido chegou ao servidor, que não respondeu");
	}),
);

t.test("brand name does not depend on EMAIL_FROM display name", (t) =>
	withFakeBrevo({}, async (brevo) => {
		await emailService.sendPasswordResetCodeEmail(
			{ to: "rafael@example.com", code: "654321" },
			brevoEnv(brevo, { EMAIL_FROM: "Kash Flow <rafa69lauri@gmail.com>", EMAIL_BRAND_NAME: "Marque’s Barbearia" }),
		);

		const { body } = brevo.requests[0];
		t.same(body.sender, { name: "Marque’s Barbearia", email: "rafa69lauri@gmail.com" });
		t.equal(body.subject, "Codigo para redefinir senha - Marque’s Barbearia");
		t.match(body.htmlContent, /Marque’s Barbearia/);
		t.notMatch(body.htmlContent, /Kash Flow/);
	}),
);

t.test("profissional invite email includes button and visible direct link", (t) =>
	withFakeBrevo({}, async (brevo) => {
		const inviteUrl = "https://example.com/accept-invite?token=abc123";
		await emailService.sendProfissionalInviteEmail(
			{ to: "samuel@example.com", profissionalName: "Samuel", shopName: "Marque’s Barbearia", inviteUrl },
			brevoEnv(brevo),
		);

		const { body } = brevo.requests[0];
		t.equal(body.subject, "Convite para acessar Marque’s Barbearia");
		t.match(body.htmlContent, /Criar acesso/);
		t.match(body.htmlContent, /Se o botao nao abrir, copie este link/);
		t.ok(body.htmlContent.split(inviteUrl).length - 1 >= 2);
	}),
);

// O log de fallback é do próprio serviço: roda em processo filho sem provedor e confere o stdout real.
t.test("without Brevo or SMTP, email is logged with stream transport", (t) =>
	withFakeBrevo({}, async (brevo) => {
		const env = { ...process.env, NODE_ENV: "test", BREVO_API_URL: brevo.url };
		for (const key of ["EMAIL_PROVIDER", "BREVO_API_KEY", "RESEND_API_KEY", "SMTP_HOST", "SMTP_USER", "SMTP_PASS"]) delete env[key];
		const script = 'require("./src/services/emailService").sendPasswordResetCodeEmail({ to: "rafael@example.com", code: "654321", shopName: "Marque’s Barbearia" }).then((r) => console.log("RESULT " + JSON.stringify(r)))';
		const out = execFileSync(process.execPath, ["-r", "tsx/cjs", "-e", script], {
			cwd: path.join(__dirname, ".."),
			env,
			encoding: "utf8",
		});
		t.same(out.trim().split("\n"), [
			"[password-reset-code] 6****1",
			'RESULT {"messageId":"workers-fallback-email-id","accepted":["rafael@example.com"]}',
		]);
		t.equal(brevo.requests.length, 0, "sem provedor nada é enviado");
	}),
);

t.test("runtimeEnv parameter overrides process.env configurations", (t) =>
	withFakeBrevo({}, async (brevo) => {
		const saved = { EMAIL_PROVIDER: process.env.EMAIL_PROVIDER, BREVO_API_KEY: process.env.BREVO_API_KEY };
		process.env.EMAIL_PROVIDER = "smtp";
		process.env.BREVO_API_KEY = "default-key";
		t.teardown(() => {
			for (const [name, value] of Object.entries(saved)) {
				if (value === undefined) delete process.env[name];
				else process.env[name] = value;
			}
		});

		const result = await emailService.sendCustomEmail(
			{ to: "rafael@example.com", subject: "Teste Override", text: "Mensagem" },
			{ EMAIL_PROVIDER: "brevo", BREVO_API_KEY: "runtime-key", BREVO_API_URL: brevo.url, EMAIL_FROM: "Sender <test@example.com>" },
		);

		t.equal(brevo.requests[0].headers["api-key"], "runtime-key");
		t.match(result, { messageId: /^fake-/ });
	}),
);

t.test("throws error in production if email provider is not brevo", async (t) => {
	await t.rejects(
		emailService.sendCustomEmail(
			{ to: "rafael@example.com", subject: "Teste", text: "Mensagem" },
			{ NODE_ENV: "production", EMAIL_PROVIDER: "smtp" },
		),
		/Provedor de e-mail 'smtp' nao configurado ou invalido para producao/,
	);
});
