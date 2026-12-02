const t = require("tap");
const { loadTestEnv, assertLocalOnly } = require("./support/local-guard");

loadTestEnv();
assertLocalOnly();

const fx = require("./support/fixtures");
const { sql, withFixtures } = require("./support/real-helpers");

t.setTimeout(120000);

// Login real pela rota; o turnstile de teste só vale com NODE_ENV=test, como nos demais testes.
const login = (app, email, password) =>
	app.inject({ method: "POST", url: "/auth/login", payload: { email, password, turnstileToken: "dummy-turnstile-token" } });

const state = async (userId) => (await sql("SELECT tentativas_login_falhas AS n, bloqueado_ate FROM usuarios WHERE id = $1", [userId]))[0];

t.test("User Identity Based Login Lockout Suite", async (t) => {
	t.test("valid login succeeds when account is not locked", (t) =>
		withFixtures(t, async (ctx, app) => {
			const user = await fx.createUser(ctx);
			const res = await login(app, user.email, user.password);
			t.equal(res.statusCode, 200, "User should successfully log in");
			t.equal(JSON.parse(res.payload).user.id, user.id);
		}),
	);

	t.test("incorrect password increments failed counter and returns 401 without enumerating user", (t) =>
		withFixtures(t, async (ctx, app) => {
			const user = await fx.createUser(ctx);
			await sql("UPDATE usuarios SET tentativas_login_falhas = 2 WHERE id = $1", [user.id]);

			const res = await login(app, user.email, "wrongpassword");

			t.equal(res.statusCode, 401);
			t.equal((await state(user.id)).n, 3, "contador de falhas foi incrementado");
		}),
	);

	t.test("locks account on 5th consecutive failed attempt and answers HTTP 429", (t) =>
		withFixtures(t, async (ctx, app) => {
			const user = await fx.createUser(ctx);
			for (let i = 1; i <= 4; i++) {
				t.equal((await login(app, user.email, "wrongpassword")).statusCode, 401, `falha ${i} ainda é 401`);
			}

			const res = await login(app, user.email, "wrongpassword");

			t.equal(res.statusCode, 429);
			const body = JSON.parse(res.payload);
			t.equal(body.code, "ACCOUNT_LOCKED");
			t.ok(body.error.includes("bloqueada"));
			const { n, bloqueado_ate } = await state(user.id);
			t.equal(n, 5);
			const minutes = (new Date(bloqueado_ate).getTime() - Date.now()) / 60000;
			t.ok(minutes > 14 && minutes <= 15, "bloqueio de 15 minutos gravado no banco");
		}),
	);

	t.test("blocks login immediately if account is currently locked", (t) =>
		withFixtures(t, async (ctx, app) => {
			const user = await fx.createUser(ctx);
			await sql("UPDATE usuarios SET tentativas_login_falhas = 5, bloqueado_ate = now() + interval '10 minutes' WHERE id = $1", [user.id]);

			const res = await login(app, user.email, "anypassword");

			t.equal(res.statusCode, 429);
			t.equal(JSON.parse(res.payload).code, "ACCOUNT_LOCKED");
			const blocked = await login(app, user.email, user.password);
			t.equal(blocked.statusCode, 429, "nem a senha correta entra durante o bloqueio");
		}),
	);

	t.test("resets failed counter on successful login after previous failed attempts", (t) =>
		withFixtures(t, async (ctx, app) => {
			const user = await fx.createUser(ctx);
			await sql("UPDATE usuarios SET tentativas_login_falhas = 3 WHERE id = $1", [user.id]);

			const res = await login(app, user.email, user.password);

			t.equal(res.statusCode, 200);
			t.equal((await state(user.id)).n, 0, "contador zerado no login com sucesso");
		}),
	);

	t.test("allows login after 15-minute lockout period expires", (t) =>
		withFixtures(t, async (ctx, app) => {
			const user = await fx.createUser(ctx);
			// Sem simular relógio: o bloqueio vencido é gravado direto no banco.
			await sql("UPDATE usuarios SET tentativas_login_falhas = 5, bloqueado_ate = now() - interval '1 minute' WHERE id = $1", [user.id]);

			const res = await login(app, user.email, user.password);

			t.equal(res.statusCode, 200, "User should be able to log in after lockout expiration");
			const { n, bloqueado_ate } = await state(user.id);
			t.equal(n, 0);
			t.equal(bloqueado_ate, null);
		}),
	);

	t.test("non-existent email answers 401 without enumerating user existence", (t) =>
		withFixtures(t, async (ctx, app) => {
			const known = await fx.createUser(ctx);
			const ghost = `fx-${ctx.runId}-ghost@fixtures.invalid`;

			const res = await login(app, ghost, "password");
			const wrongPassword = await login(app, known.email, "password");

			t.equal(res.statusCode, 401);
			t.equal(res.payload, wrongPassword.payload, "mesma resposta de senha errada");
			t.same(await sql("SELECT id FROM usuarios WHERE email = $1", [ghost]), [], "nenhum usuário foi criado");
		}),
	);
});
