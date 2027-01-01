const t = require("tap");
const { loadTestEnv, assertLocalOnly } = require("./support/local-guard");

loadTestEnv();
assertLocalOnly();

const fx = require("./support/fixtures");

t.setTimeout(120000);

t.test("fixtures reais: login, papéis e resíduo zero", async (t) => {
	const before = await fx.countAllTables();
	const ctx = fx.createFixtureContext();
	const app = await fx.buildTestApp();
	try {
		const owner = await fx.createUser(ctx, { nome: "Dono Fixture" });
		const shop = await fx.createShop(ctx, { ownerId: owner.id });
		const profissionalUser = await fx.createUser(ctx, { nome: "Profissional Fixture" });
		await fx.createProfissional(ctx, { shopId: shop.id, userId: profissionalUser.id });

		const ownerAuth = await fx.loginAs(app, owner);
		const me = await app.inject({ method: "GET", url: "/auth/me", headers: ownerAuth });
		t.equal(me.statusCode, 200);
		t.equal(JSON.parse(me.payload).role, "admin");
		t.equal(JSON.parse(me.payload).negocio_id, shop.id);

		const profissionalAuth = await fx.loginAs(app, profissionalUser);
		const profissionalMe = await app.inject({ method: "GET", url: "/auth/me", headers: profissionalAuth });
		t.equal(JSON.parse(profissionalMe.payload).role, "profissional");

		const forbidden = await app.inject({
			method: "POST",
			url: "/services",
			headers: profissionalAuth,
			payload: { nome: "Corte", preco: 30, duracao_minutos: 30 },
		});
		t.equal(forbidden.statusCode, 403);
		t.equal(JSON.parse(forbidden.payload).error, "Forbidden: insufficient permissions");

		const unverified = await fx.createUser(ctx, { verified: false });
		await t.rejects(fx.loginAs(app, unverified), /403/, "e-mail não verificado não entra");
	} finally {
		await app.close();
		await fx.cleanup(ctx);
	}
	await fx.assertNoResidue(ctx);
	t.same(await fx.countAllTables(), before, "contagem de linhas igual antes e depois");
});
