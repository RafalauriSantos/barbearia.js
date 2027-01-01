const t = require("tap");
const crypto = require("crypto");
const { loadTestEnv, assertLocalOnly } = require("./support/local-guard");

loadTestEnv();
assertLocalOnly();

const fx = require("./support/fixtures");
const { sql, ownerWithShop, withFixtures } = require("./support/real-helpers");
const { startFakeBrevo } = require("./support/fake-brevo");
const { env } = require("../src/config/env");

t.setTimeout(120000);

// App real + serviço de e-mail real; o "provedor" é um servidor HTTP local, então nada sai da máquina.
// O serviço lê process.env a cada envio, por isso a configuração vale só enquanto o teste roda.
async function withInviteFlow(t, fn) {
	const brevo = await startFakeBrevo();
	const keys = ["EMAIL_PROVIDER", "BREVO_API_KEY", "BREVO_API_URL", "RESEND_API_KEY"];
	const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
	Object.assign(process.env, { EMAIL_PROVIDER: "brevo", BREVO_API_KEY: "xkeysib-test", BREVO_API_URL: brevo.url });
	delete process.env.RESEND_API_KEY;
	try {
		await withFixtures(t, (ctx, app) => fn(ctx, app, brevo));
	} finally {
		for (const k of keys) {
			if (saved[k] === undefined) delete process.env[k];
			else process.env[k] = saved[k];
		}
		await brevo.close();
	}
}

const sha256 = (value) => crypto.createHash("sha256").update(value).digest("hex");
const inviteProfissional = (app, headers, profissionalId, email) =>
	app.inject({ method: "POST", url: `/profissionais/${profissionalId}/invite`, headers, payload: { email } });

// Extrai o link de convite do HTML do e-mail recebido pelo servidor local.
function inviteTokenFrom(request) {
	const match = request.body.htmlContent.match(/href="([^"]*\/accept-invite\?token=([0-9a-f]+))"/);
	return match && { url: match[1], token: match[2] };
}

t.test("admin creates profissional invite and dev url", (t) =>
	withInviteFlow(t, async (ctx, app, brevo) => {
		const { owner, shop, headers } = await ownerWithShop(ctx, app, "Dono Convite");
		const profissional = await fx.createProfissional(ctx, { shopId: shop.id, userId: null, nome: "Joao" });
		const email = `fx-${ctx.runId}-convite@fixtures.invalid`;

		const res = await inviteProfissional(app, headers, profissional.id, email);

		t.equal(res.statusCode, 201);
		const result = JSON.parse(res.payload);
		t.equal(result.invite.email, email);
		t.match(result.inviteUrl, /\/accept-invite\?token=/);

		// Efeito no banco: convite pendente guardado só com o hash do token, e e-mail gravado no profissional.
		const token = result.inviteUrl.split("token=")[1];
		const [row] = await sql("SELECT * FROM convites_profissionais WHERE profissional_id = $1", [profissional.id]);
		t.equal(row.token_hash.length, 64);
		t.equal(row.token_hash, sha256(token));
		t.equal(row.email, email);
		t.equal(row.negocio_id, shop.id);
		t.equal(row.criado_por_usuario_id, owner.id);
		t.equal(row.aceito_em, null);
		t.equal(row.revogado_em, null);
		t.equal((await sql("SELECT email FROM profissionais WHERE id = $1", [profissional.id]))[0].email, email);

		// O e-mail chegou ao servidor local com destinatário, assunto e o mesmo link do convite.
		t.equal(brevo.requests.length, 1, "um único envio, e foi para o servidor local");
		const [req] = brevo.requests;
		t.equal(req.headers["api-key"], "xkeysib-test");
		t.same(req.body.to, [{ email }]);
		t.match(req.body.subject, /^Convite para acessar /);
		t.equal(inviteTokenFrom(req).url, result.inviteUrl);
		t.equal(result.inviteUrl, `${env.APP_URL.replace(/\/$/, "")}/accept-invite?token=${token}`);
	}),
);

t.test("new invite revokes the previous pending one", (t) =>
	withInviteFlow(t, async (ctx, app, brevo) => {
		const { shop, headers } = await ownerWithShop(ctx, app, "Dono Reconvite");
		const profissional = await fx.createProfissional(ctx, { shopId: shop.id, userId: null, nome: "Joao" });
		const email = `fx-${ctx.runId}-convite@fixtures.invalid`;

		await inviteProfissional(app, headers, profissional.id, email);
		await inviteProfissional(app, headers, profissional.id, email);

		const rows = await sql("SELECT revogado_em FROM convites_profissionais WHERE profissional_id = $1 ORDER BY criado_em", [profissional.id]);
		t.equal(rows.length, 2);
		t.ok(rows[0].revogado_em, "primeiro convite revogado");
		t.equal(rows[1].revogado_em, null, "segundo convite pendente");
		t.equal(brevo.requests.length, 2);
		t.not(inviteTokenFrom(brevo.requests[0]).token, inviteTokenFrom(brevo.requests[1]).token);
	}),
);

t.test("accept invite creates verified user and links profissional", (t) =>
	withInviteFlow(t, async (ctx, app, brevo) => {
		const { shop, headers } = await ownerWithShop(ctx, app, "Dono Aceite");
		const profissional = await fx.createProfissional(ctx, { shopId: shop.id, userId: null, nome: "Joao" });
		const email = `fx-${ctx.runId}-convite@fixtures.invalid`;
		await inviteProfissional(app, headers, profissional.id, email);
		const { token } = inviteTokenFrom(brevo.requests[0]);

		const info = await app.inject({ method: "GET", url: `/invites/${token}` });
		t.equal(info.statusCode, 200);
		t.equal(JSON.parse(info.payload).email, email);

		const res = await app.inject({ method: "POST", url: `/invites/${token}/accept`, payload: { password: "supersecret" } });

		t.equal(res.statusCode, 200);
		const result = JSON.parse(res.payload);
		t.equal(result.user.role, "profissional");
		t.equal(result.user.email, email);
		t.equal(result.user.negocio_id, shop.id);
		t.equal(result.user.profissional_id, profissional.id);
		t.ok(result.accessToken);
		t.ok(result.refreshToken);

		// Efeito no banco: usuário verificado criado, profissional vinculado a ele e convite marcado como aceito.
		const [user] = await sql("SELECT id, email_verificado_em FROM usuarios WHERE email = $1", [email]);
		t.ok(user.email_verificado_em, "usuário já verificado");
		t.equal(result.user.id, user.id);
		t.equal((await sql("SELECT usuario_id FROM profissionais WHERE id = $1", [profissional.id]))[0].usuario_id, user.id);
		t.ok((await sql("SELECT aceito_em FROM convites_profissionais WHERE profissional_id = $1", [profissional.id]))[0].aceito_em);

		// A sessão devolvida e a senha criada valem de verdade.
		const me = await app.inject({ method: "GET", url: "/auth/me", headers: { authorization: `Bearer ${result.accessToken}` } });
		t.equal(me.statusCode, 200);
		await t.resolves(fx.loginAs(app, { email, password: "supersecret" }));

		// Convite aceito não pode ser usado de novo.
		const again = await app.inject({ method: "POST", url: `/invites/${token}/accept`, payload: { password: "supersecret" } });
		t.equal(again.statusCode, 400);
		t.equal(JSON.parse(again.payload).code, "INVITE_ALREADY_ACCEPTED");
	}),
);
