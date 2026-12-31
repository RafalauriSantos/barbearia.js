const t = require("tap");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const { loadTestEnv, assertLocalOnly } = require("./support/local-guard");

loadTestEnv();
assertLocalOnly();

const fx = require("./support/fixtures");
const { sql, ownerWithShop, withFixtures } = require("./support/real-helpers");

t.setTimeout(120000);

// Mesmo segredo e mesmo cálculo que o produto usa para guardar o hash dos códigos.
const jwtSecret = process.env.JWT_SECRET || "development-only-secret-change-before-production";
const hashCode = (code) => crypto.pbkdf2Sync(String(code), jwtSecret, 10000, 32, "sha256").toString("hex");
const TURNSTILE = "dummy-turnstile-token";

const post = (app, url, payload) => app.inject({ method: "POST", url, payload });
const userRow = async (id) => (await sql("SELECT senha_hash, token_version, email_verificado_em FROM usuarios WHERE id = $1", [id]))[0];

// Cadastro real pela rota. O IP é único por chamada para o limite de cadastros por IP não acumular entre rodadas;
// o registro do cadastro (registration_logs) e o usuário criado são removidos pelo teste/cleanup.
async function registerViaRoute(ctx, app, label) {
	const email = `fx-${ctx.runId}-${label}@fixtures.invalid`;
	const ip = `10.${parseInt(ctx.runId.slice(0, 2), 16)}.${parseInt(ctx.runId.slice(2, 4), 16)}.${parseInt(ctx.runId.slice(4, 6), 16) || 1}`;
	const res = await app.inject({
		method: "POST",
		url: "/auth/register",
		remoteAddress: ip,
		payload: { email, password: "supersecret", turnstileToken: TURNSTILE },
	});
	try {
		const body = JSON.parse(res.payload);
		if (body.user?.id) ctx.users.push(body.user.id);
		return { res, body, email };
	} finally {
		await sql("DELETE FROM registration_logs WHERE ip_address = $1", [ip]);
	}
}

t.test("POST /auth/register creates a user", (t) =>
	withFixtures(t, async (ctx, app) => {
		const { res, body, email } = await registerViaRoute(ctx, app, "reg");

		t.equal(res.statusCode, 201);
		t.ok(body.user);
		t.equal(body.user.email, email);
		t.equal(body.email_verification_required, true);
		t.equal(body.verification_method, "code");
		t.match(body.verificationCode, /^\d{6}$/);
		t.notOk(body.verificationUrl);

		// create_workspace: o produto criou negocio e profissional dono para o usuário novo.
		const shops = await sql("SELECT id FROM negocios WHERE usuario_dono_id = $1", [body.user.id]);
		t.equal(shops.length, 1, "workspace criado");
		const profissionais = await sql("SELECT cargo FROM profissionais WHERE usuario_id = $1 AND negocio_id = $2", [body.user.id, shops[0].id]);
		t.equal(profissionais.length, 1);
		t.equal(profissionais[0].cargo, "dono");
		// O código devolvido é o que ficou guardado (só o hash) para o usuário.
		const codes = await sql("SELECT code_hash FROM email_verification_codes WHERE user_id = $1 AND usado_em IS NULL", [body.user.id]);
		t.same(codes.map((c) => c.code_hash), [hashCode(body.verificationCode)]);
		t.equal((await userRow(body.user.id)).email_verificado_em, null, "continua não verificado");
	}),
);

t.test("GET /auth/me returns current user from token", (t) =>
	withFixtures(t, async (ctx, app) => {
		const { owner, shop, headers } = await ownerWithShop(ctx, app, "Renan");

		const res = await app.inject({ method: "GET", url: "/auth/me", headers });

		t.equal(res.statusCode, 200);
		const body = JSON.parse(res.payload);
		t.equal(body.id, owner.id);
		t.equal(body.nome, "Renan");
		t.equal(body.email, owner.email);
		t.equal(body.role, "admin");
		t.equal(body.negocio_id, shop.id);
		// Dono real: o produto vincula (cria) o profissional "dono" na primeira leitura, então profissional_id é o dele, não null.
		const ownerProfissional = await sql("SELECT id FROM profissionais WHERE usuario_id = $1 AND negocio_id = $2", [owner.id, shop.id]);
		t.equal(ownerProfissional.length, 1);
		t.equal(body.profissional_id, ownerProfissional[0].id);
		t.notOk(body.password_hash);
		t.notOk(body.senha_hash);

		// Usuário sem negocio nem profissional: os campos vêm nulos (o null original).
		const loner = await fx.createUser(ctx, { nome: "Sem Negocio" });
		const lonerMe = JSON.parse((await app.inject({ method: "GET", url: "/auth/me", headers: await fx.loginAs(app, loner) })).payload);
		t.equal(lonerMe.role, "admin");
		t.equal(lonerMe.negocio_id, null);
		t.equal(lonerMe.profissional_id, null);
	}),
);

t.test("POST /auth/login returns tokens for valid credentials", (t) =>
	withFixtures(t, async (ctx, app) => {
		const user = await fx.createUser(ctx);

		const res = await post(app, "/auth/login", { email: user.email, password: user.password, turnstileToken: TURNSTILE });

		t.equal(res.statusCode, 200);
		const body = JSON.parse(res.payload);
		t.ok(body.accessToken);
		t.ok(body.refreshToken);
	}),
);

t.test("POST /auth/login rejects unverified users", (t) =>
	withFixtures(t, async (ctx, app) => {
		const user = await fx.createUser(ctx, { verified: false });

		const res = await post(app, "/auth/login", { email: user.email, password: user.password, turnstileToken: TURNSTILE });

		t.equal(res.statusCode, 403);
		t.equal(JSON.parse(res.payload).code, "EMAIL_NOT_VERIFIED");
	}),
);

t.test("POST /auth/verify-code marks user as verified", (t) =>
	withFixtures(t, async (ctx, app) => {
		// Código real: vem do cadastro pela rota, não de um valor fixo.
		const { body: registered, email } = await registerViaRoute(ctx, app, "vc");
		const code = registered.verificationCode;

		const res = await post(app, "/auth/verify-code", { email, code });

		t.equal(res.statusCode, 200);
		const body = JSON.parse(res.payload);
		t.equal(body.ok, true);
		t.equal(body.user.id, registered.user.id);
		t.ok(body.accessToken);
		t.ok(body.refreshToken);
		t.notOk(body.user.password_hash);
		t.notOk(body.user.senha_hash);
		t.ok((await userRow(registered.user.id)).email_verificado_em, "verificado no banco");
		const used = await sql("SELECT usado_em FROM email_verification_codes WHERE user_id = $1", [registered.user.id]);
		t.ok(used.every((c) => c.usado_em), "código consumido");

		const reused = await post(app, "/auth/verify-code", { email, code });
		t.equal(JSON.parse(reused.payload).alreadyVerified, true, "segunda chamada não emite novos tokens");
	}),
);

t.test("POST /auth/verify-code rejects a wrong code and does not verify", (t) =>
	withFixtures(t, async (ctx, app) => {
		const { body: registered, email } = await registerViaRoute(ctx, app, "vcbad");
		const wrong = registered.verificationCode === "000000" ? "000001" : "000000";

		const res = await post(app, "/auth/verify-code", { email, code: wrong });

		t.equal(res.statusCode, 400);
		t.equal(JSON.parse(res.payload).code, "INVALID_VERIFICATION_CODE");
		t.equal((await userRow(registered.user.id)).email_verificado_em, null);
	}),
);

t.test("POST /auth/verify-code does not issue tokens for already verified email", (t) =>
	withFixtures(t, async (ctx, app) => {
		const user = await fx.createUser(ctx, { nome: "Renan" });

		const res = await post(app, "/auth/verify-code", { email: user.email, code: "123456" });

		t.equal(res.statusCode, 200);
		const body = JSON.parse(res.payload);
		t.equal(body.ok, true);
		t.equal(body.alreadyVerified, true);
		t.notOk(body.accessToken);
		t.notOk(body.refreshToken);
		t.equal(body.user.id, user.id);
	}),
);

t.test("POST /auth/forgot-password sends reset code without exposing users", (t) =>
	withFixtures(t, async (ctx, app) => {
		const user = await fx.createUser(ctx);

		const res = await post(app, "/auth/forgot-password", { email: user.email, turnstileToken: TURNSTILE });

		t.equal(res.statusCode, 200);
		const body = JSON.parse(res.payload);
		t.equal(body.ok, true);
		t.match(body.resetCode, /^\d{6}$/);
		// O envio em si só é provado pelo capturador SMTP (fase própria); aqui o efeito local: o código devolvido é o guardado.
		const stored = await sql("SELECT code_hash FROM password_reset_codes WHERE user_id = $1 AND usado_em IS NULL", [user.id]);
		t.same(stored.map((c) => c.code_hash), [hashCode(body.resetCode)]);

		const unknown = await post(app, "/auth/forgot-password", { email: `fx-${ctx.runId}-ninguem@fixtures.invalid`, turnstileToken: TURNSTILE });
		t.equal(unknown.statusCode, 200);
		t.same(JSON.parse(unknown.payload), { ok: true }, "e-mail inexistente responde igual, sem código");
	}),
);

t.test("POST /auth/reset-password updates password with valid code", (t) =>
	withFixtures(t, async (ctx, app) => {
		const user = await fx.createUser(ctx);
		const before = await userRow(user.id);
		const { resetCode } = JSON.parse((await post(app, "/auth/forgot-password", { email: user.email, turnstileToken: TURNSTILE })).payload);

		const res = await post(app, "/auth/reset-password", { email: user.email, code: resetCode, password: "NewPassword123" });

		t.equal(res.statusCode, 200);
		t.equal(JSON.parse(res.payload).ok, true);
		const after = await userRow(user.id);
		t.ok(await bcrypt.compare("NewPassword123", after.senha_hash), "senha nova gravada");
		t.equal(Number(after.token_version), Number(before.token_version) + 1, "token_version incrementado");
		t.same(after.email_verificado_em, before.email_verificado_em, "verificação de e-mail não mexida");
		const login = await post(app, "/auth/login", { email: user.email, password: "NewPassword123", turnstileToken: TURNSTILE });
		t.equal(login.statusCode, 200, "login com a senha nova");

		const again = await post(app, "/auth/reset-password", { email: user.email, code: resetCode, password: "Another123456" });
		t.equal(again.statusCode, 400, "código só vale uma vez");
	}),
);

t.test("POST /auth/verify-email marks user as verified", (t) =>
	withFixtures(t, async (ctx, app) => {
		const user = await fx.createUser(ctx, { verified: false });
		// Nenhuma rota atual emite esse token (o cadastro usa código); o link é montado com o segredo real do produto.
		const token = jwt.sign({ type: "email-verification", userId: user.id, email: user.email }, jwtSecret);

		const res = await post(app, "/auth/verify-email", { token });

		t.equal(res.statusCode, 200);
		const body = JSON.parse(res.payload);
		t.equal(body.ok, true);
		t.equal(body.user.id, user.id);
		t.notOk(body.user.password_hash);
		t.notOk(body.user.senha_hash);
		t.ok((await userRow(user.id)).email_verificado_em, "verificado no banco");
	}),
);
