const t = require("tap");
const jwt = require("jsonwebtoken");
const { sign } = require("hono/jwt");
const { loadTestEnv, assertLocalOnly } = require("./support/local-guard");

loadTestEnv();
assertLocalOnly();

const fx = require("./support/fixtures");
const { sql, withFixtures } = require("./support/real-helpers");
const worker = require("../../src/index.js");
const app = worker.default || worker;

t.setTimeout(120000);

const DEV_SECRET = "development-only-secret-change-before-production";
const workerEnv = () => ({
	NODE_ENV: "test",
	SUPABASE_URL: process.env.SUPABASE_URL,
	SUPABASE_SERVICE_KEY: process.env.SUPABASE_SERVICE_KEY,
	JWT_SECRET: process.env.JWT_SECRET,
});

const call = (path, { method = "GET", token, body, env = workerEnv() } = {}) =>
	app.request(
		path,
		{
			method,
			headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
			...(body ? { body: JSON.stringify(body) } : {}),
		},
		env,
	);

const workerLogin = async (user) => {
	const res = await call("/auth/login", { method: "POST", body: { email: user.email, password: user.password } });
	return { res, body: await res.json() };
};

t.test("Worker: refresh token não vale como access token", (t) =>
	withFixtures(t, async (ctx) => {
		const user = await fx.createUser(ctx);
		const { body } = await workerLogin(user);
		t.equal((await call("/auth/me", { token: body.accessToken })).status, 200, "access token vale");
		t.equal((await call("/auth/me", { token: body.refreshToken })).status, 401, "refresh token como access -> 401");
	}),
);

t.test("Fastify: refresh token não vale como access token", (t) =>
	withFixtures(t, async (ctx, fastify) => {
		const user = await fx.createUser(ctx);
		const login = await fastify.inject({
			method: "POST",
			url: "/auth/login",
			payload: { email: user.email, password: user.password, turnstileToken: "dummy-turnstile-token" },
		});
		const { accessToken, refreshToken } = JSON.parse(login.payload);
		const me = (token) => fastify.inject({ method: "GET", url: "/auth/me", headers: { authorization: `Bearer ${token}` } });
		t.equal((await me(accessToken)).statusCode, 200, "access token vale");
		t.equal((await me(refreshToken)).statusCode, 401, "refresh token como access -> 401");
	}),
);

t.test("Worker: login e refresh emitem tokenVersion e respeitam token_version", (t) =>
	withFixtures(t, async (ctx) => {
		const user = await fx.createUser(ctx);
		const first = (await workerLogin(user)).body;
		t.equal(jwt.decode(first.accessToken).tokenVersion, 1, "access com tokenVersion 1");
		t.equal(jwt.decode(first.refreshToken).tokenVersion, 1, "refresh com tokenVersion 1");

		const refreshed = await call("/auth/refresh", { method: "POST", body: { refreshToken: first.refreshToken } });
		t.equal(refreshed.status, 200);
		const newAccess = (await refreshed.json()).accessToken;
		t.equal(jwt.decode(newAccess).tokenVersion, 1, "access renovado com tokenVersion 1");
		t.equal((await call("/auth/me", { token: newAccess })).status, 200);

		// Troca de senha/logout incrementa token_version: tudo emitido antes deixa de valer.
		await sql("UPDATE usuarios SET token_version = 2 WHERE id = $1", [user.id]);
		t.equal((await call("/auth/me", { token: first.accessToken })).status, 401, "access defasado -> 401");
		const stale = await call("/auth/refresh", { method: "POST", body: { refreshToken: first.refreshToken } });
		t.equal(stale.status, 401, "refresh defasado -> 401");

		const second = (await workerLogin(user)).body;
		t.equal(jwt.decode(second.accessToken).tokenVersion, 2, "login novo carrega tokenVersion 2");
		t.equal((await call("/auth/me", { token: second.accessToken })).status, 200, "token novo passa em rota protegida");
		t.equal((await call("/profile", { token: second.accessToken })).status !== 401, true, "e em outra rota protegida");
	}),
);

t.test("Worker: /auth/refresh com usuário removido -> 401", (t) =>
	withFixtures(t, async (ctx) => {
		const user = await fx.createUser(ctx);
		const { body } = await workerLogin(user);
		await sql("DELETE FROM usuarios WHERE id = $1", [user.id]);
		t.equal((await call("/auth/refresh", { method: "POST", body: { refreshToken: body.refreshToken } })).status, 401);
		t.equal((await call("/auth/me", { token: body.accessToken })).status, 401, "access de usuário removido -> 401");
	}),
);

t.test("Worker: segredo de desenvolvimento só fora de produção", (t) =>
	withFixtures(t, async (ctx) => {
		const user = await fx.createUser(ctx);
		const devToken = await sign(
			{ userId: user.id, tokenVersion: 1, exp: Math.floor(Date.now() / 1000) + 600 },
			DEV_SECRET,
			"HS256",
		);
		const saved = process.env.JWT_SECRET;
		delete process.env.JWT_SECRET;
		try {
			const { JWT_SECRET, ...noSecret } = workerEnv();
			t.equal((await call("/auth/me", { token: devToken, env: noSecret })).status, 200, "fora de produção o fallback de dev funciona");

			const prod = await call("/auth/me", { token: devToken, env: { ...noSecret, NODE_ENV: "production" } });
			t.equal(prod.status, 500, "produção sem JWT_SECRET -> 500");
			const text = await prod.text();
			t.notMatch(text, /secret|jwt/i, "resposta genérica, sem detalhe interno");
		} finally {
			process.env.JWT_SECRET = saved;
		}
	}),
);
