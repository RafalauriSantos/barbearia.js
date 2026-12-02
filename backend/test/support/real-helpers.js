// Helpers comuns dos testes reais: SQL direto no banco local, dono+barbearia com login real e ciclo de limpeza.
const fx = require("./fixtures");
const { Client } = require("pg");

async function sql(text, params) {
	const client = new Client({ connectionString: process.env.DATABASE_URL, ssl: false });
	await client.connect();
	try {
		return (await client.query(text, params)).rows;
	} finally {
		await client.end();
	}
}

// Dono + barbearia + login real; tudo registrado em ctx para o cleanup.
async function ownerWithShop(ctx, app, nome) {
	const owner = await fx.createUser(ctx, { nome });
	const shop = await fx.createShop(ctx, { ownerId: owner.id, nome });
	return { owner, shop, headers: await fx.loginAs(app, owner) };
}

// Barbeiro (não dono) com usuário próprio, vinculado à barbearia, e login real.
async function barberWithLogin(ctx, app, shop, nome = "Barbeiro Fixture") {
	const user = await fx.createUser(ctx, { nome });
	const barber = await fx.createBarber(ctx, { shopId: shop.id, userId: user.id, nome });
	return { user, barber, headers: await fx.loginAs(app, user) };
}

// Forma de pagamento padrão da barbearia (criada junto com ela) pelo código, ex.: "pix".
async function paymentMethodId(shopId, codigo = "pix") {
	return (await sql("SELECT id FROM formas_pagamento WHERE barbearia_id = $1 AND codigo = $2", [shopId, codigo]))[0].id;
}

// Cria contexto + app real, roda o teste e garante limpeza sem resíduo.
async function withFixtures(t, fn) {
	const before = await fx.countAllTables();
	const ctx = fx.createFixtureContext();
	const app = await fx.buildTestApp();
	try {
		await fn(ctx, app);
	} finally {
		await app.close();
		await fx.cleanup(ctx);
	}
	await fx.assertNoResidue(ctx);
	t.same(await fx.countAllTables(), before, "sem resíduo no banco");
}

module.exports = { sql, ownerWithShop, barberWithLogin, paymentMethodId, withFixtures };
