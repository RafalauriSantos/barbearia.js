const t = require("tap");
const { loadTestEnv, assertLocalOnly } = require("./support/local-guard");

loadTestEnv();
assertLocalOnly();

const { ownerWithShop, withFixtures } = require("./support/real-helpers");
const { startFakeBrevo } = require("./support/fake-brevo");
const worker = require("../../src/index.js");
const workerApp = worker.default || worker;

t.setTimeout(120000);

const workerEnv = (brevoUrl) => ({
	NODE_ENV: "test",
	SUPABASE_URL: process.env.SUPABASE_URL,
	SUPABASE_SERVICE_KEY: process.env.SUPABASE_SERVICE_KEY,
	JWT_SECRET: process.env.JWT_SECRET,
	EMAIL_PROVIDER: "brevo",
	BREVO_API_KEY: "xkeysib-test",
	BREVO_API_URL: brevoUrl,
});

// Mesmo contrato nos dois runtimes: Fastify (app.inject) e Worker de produção (app.request), sem mock.
const runtimes = {
	fastify: (app) => async (method, url, { headers, body } = {}) => {
		const res = await app.inject({ method, url, headers, ...(body ? { payload: body } : {}) });
		return { status: res.statusCode, body: res.payload ? JSON.parse(res.payload) : null };
	},
	worker: (_app, env) => async (method, url, { headers, body } = {}) => {
		const res = await workerApp.request(
			url,
			{ method, headers: { "Content-Type": "application/json", ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) },
			env,
		);
		const text = await res.text();
		let parsed = null;
		try { parsed = text ? JSON.parse(text) : null; } catch { parsed = text; } // 404 padrão do Hono é texto
		return { status: res.status, body: parsed };
	},
};

for (const name of Object.keys(runtimes)) {
	t.test(`${name}: CRUD de /profissionais, convite, /health/db e /barbers inexistente`, async (t) => {
		const brevo = await startFakeBrevo();
		const saved = { EMAIL_PROVIDER: process.env.EMAIL_PROVIDER, BREVO_API_KEY: process.env.BREVO_API_KEY, BREVO_API_URL: process.env.BREVO_API_URL };
		Object.assign(process.env, { EMAIL_PROVIDER: "brevo", BREVO_API_KEY: "xkeysib-test", BREVO_API_URL: brevo.url });
		try {
			await withFixtures(t, async (ctx, app) => {
				const { headers } = await ownerWithShop(ctx, app, "Dono API");
				const call = runtimes[name](app, workerEnv(brevo.url));
				const ok = (res, msg) => t.ok(res.status >= 200 && res.status < 300, `${msg} (HTTP ${res.status})`);

				const created = await call("POST", "/profissionais", { headers, body: { nome: "Esteticista Um", comissao_percent: 40 } });
				ok(created, "POST /profissionais");
				const id = created.body.id;

				const list = await call("GET", "/profissionais", { headers });
				ok(list, "GET /profissionais");
				t.ok(list.body.some((p) => p.id === id), "lista traz o profissional criado");

				const patched = await call("PATCH", `/profissionais/${id}`, { headers, body: { nome: "Esteticista Dois" } });
				ok(patched, "PATCH /profissionais/:id");

				const email = `fx-${ctx.runId}-api@fixtures.invalid`;
				const invited = await call("POST", `/profissionais/${id}/invite`, { headers, body: { email } });
				ok(invited, "POST /profissionais/:id/invite");

				const removed = await call("DELETE", `/profissionais/${id}`, { headers });
				ok(removed, "DELETE /profissionais/:id");

				const health = await call("GET", "/health/db");
				ok(health, "GET /health/db");
				t.same(health.body, { ok: true, database: true });

				for (const [method, url] of [["GET", "/barbers"], ["POST", "/barbers"], ["PATCH", `/barbers/${id}`], ["POST", `/barbers/${id}/invite`], ["DELETE", `/barbers/${id}`]]) {
					t.equal((await call(method, url, { headers, body: method === "GET" || method === "DELETE" ? undefined : {} })).status, 404, `${method} ${url} -> 404`);
				}
			});
		} finally {
			for (const [k, v] of Object.entries(saved)) {
				if (v === undefined) delete process.env[k];
				else process.env[k] = v;
			}
			await brevo.close();
		}
	});
}
