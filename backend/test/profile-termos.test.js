const t = require("tap");
const { loadTestEnv, assertLocalOnly } = require("./support/local-guard");

loadTestEnv();
assertLocalOnly();

const { sql, ownerWithShop, profissionalWithLogin, withFixtures } = require("./support/real-helpers");
const { startFakeBrevo } = require("./support/fake-brevo");

t.setTimeout(120000);

const termos = { profissional: { singular: "Esteticista", plural: "Esteticistas" } };

t.test("GET/PUT /profile persistem termos só para o dono do próprio negócio", (t) =>
	withFixtures(t, async (ctx, app) => {
		const a = await ownerWithShop(ctx, app, "Dono A");
		const b = await ownerWithShop(ctx, app, "Dono B");
		const call = (h, method, payload) => app.inject({ method, url: "/profile", headers: h, ...(payload ? { payload } : {}) });
		const termosOf = async (h) => JSON.parse((await call(h, "GET")).payload).termos;

		t.same(await termosOf(a.headers), {}, "sem termos gravados devolve {}");

		const put = await call(a.headers, "PUT", { termos });
		t.equal(put.statusCode, 200);
		t.same(JSON.parse(put.payload).termos, termos, "PUT devolve o objeto gravado");
		t.same(await termosOf(a.headers), termos, "GET devolve o que foi gravado");
		t.same(await termosOf(b.headers), {}, "negócio B não é afetado");
		t.same((await sql("SELECT termos FROM negocios WHERE id = $1", [b.shop.id]))[0].termos, {});

		const replaced = await call(a.headers, "PUT", { termos: { cliente: { singular: "Paciente", plural: "Pacientes" } } });
		t.same(JSON.parse(replaced.payload).termos, { cliente: { singular: "Paciente", plural: "Pacientes" } }, "PUT substitui o objeto inteiro");

		const bad = [
			["31 caracteres", "a".repeat(31)],
			["dígito", "Esteticista2"],
			["símbolo", "Esteti<cista>"],
			["vazio", "   "],
		];
		for (const [nome, singular] of bad) {
			const res = await call(a.headers, "PUT", { termos: { profissional: { singular, plural: "Ok" } } });
			t.equal(res.statusCode, 400, `${nome} => 400`);
			t.equal(JSON.parse(res.payload).code, "VALIDATION_ERROR");
		}
		t.equal((await call(a.headers, "PUT", { termos: { profissional: { singular: "Ok-Ção é", plural: "Ok" } } })).statusCode, 200, "acento, hífen e espaço passam");
	}),
);

t.test("profissional comum não altera termos (403)", (t) =>
	withFixtures(t, async (ctx, app) => {
		const owner = await ownerWithShop(ctx, app, "Dono C");
		const prof = await profissionalWithLogin(ctx, app, owner.shop, "Prof C");

		const res = await app.inject({ method: "PUT", url: "/profile", headers: prof.headers, payload: { termos } });
		t.equal(res.statusCode, 403);
		t.same((await sql("SELECT termos FROM negocios WHERE id = $1", [owner.shop.id]))[0].termos, {});
	}),
);

t.test("e-mail de convite usa o termo do negócio, ou 'profissional' por padrão", async (t) => {
	const brevo = await startFakeBrevo();
	const saved = { EMAIL_PROVIDER: process.env.EMAIL_PROVIDER, BREVO_API_KEY: process.env.BREVO_API_KEY, BREVO_API_URL: process.env.BREVO_API_URL };
	Object.assign(process.env, { EMAIL_PROVIDER: "brevo", BREVO_API_KEY: "xkeysib-test", BREVO_API_URL: brevo.url });
	try {
		await withFixtures(t, async (ctx, app) => {
			const { headers } = await ownerWithShop(ctx, app, "Dono D");
			const invite = async (n) => {
				const { id } = JSON.parse((await app.inject({ method: "POST", url: "/profissionais", headers, payload: { nome: `Convidado ${n}`, comissao_percent: 10 } })).payload);
				const res = await app.inject({ method: "POST", url: `/profissionais/${id}/invite`, headers, payload: { email: `fx-${ctx.runId}-t${n}@fixtures.invalid` } });
				t.ok(res.statusCode < 300, `convite ${n} (HTTP ${res.statusCode})`);
				return brevo.requests.at(-1).body.htmlContent;
			};

			t.match(await invite(1), "como profissional", "padrão");
			await app.inject({ method: "PUT", url: "/profile", headers, payload: { termos } });
			const html = await invite(2);
			t.match(html, "como esteticista");
			t.notMatch(html, /barbeiro/i);
		});
	} finally {
		for (const [k, v] of Object.entries(saved)) {
			if (v === undefined) delete process.env[k];
			else process.env[k] = v;
		}
		await brevo.close();
	}
});
