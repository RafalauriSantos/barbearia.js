const t = require("tap");
const { loadTestEnv, assertLocalOnly } = require("./support/local-guard");

loadTestEnv();
assertLocalOnly();

const { sql, ownerWithShop, withFixtures } = require("./support/real-helpers");

t.setTimeout(120000);

t.test("GET /services returns list", (t) =>
	withFixtures(t, async (ctx, app) => {
		const a = await ownerWithShop(ctx, app, "Dono A");
		const b = await ownerWithShop(ctx, app, "Dono B");
		await sql("INSERT INTO servicos (barbearia_id, nome, preco) VALUES ($1, 'Corte', 40), ($2, 'Barba B', 20)", [a.shop.id, b.shop.id]);

		const res = await app.inject({ method: "GET", url: "/services", headers: a.headers });
		t.equal(res.statusCode, 200);
		const body = JSON.parse(res.payload);
		t.ok(Array.isArray(body));
		t.equal(body.length, 1);
		t.equal(body[0].name, "Corte");
		t.equal(body[0].price, 40);
		t.equal(body[0].barbearia_id, a.shop.id);
	}),
);

t.test("POST /services creates service", (t) =>
	withFixtures(t, async (ctx, app) => {
		const a = await ownerWithShop(ctx, app, "Dono A");

		const res = await app.inject({ method: "POST", url: "/services", headers: a.headers, payload: { name: "Teste", price: 10 } });
		t.equal(res.statusCode, 201);
		const body = JSON.parse(res.payload);
		t.equal(body.name, "Teste");
		t.equal(body.barbearia_id, a.shop.id);
		const rows = await sql("SELECT nome, preco::float AS preco, barbearia_id FROM servicos WHERE id = $1", [body.id]);
		t.same(rows, [{ nome: "Teste", preco: 10, barbearia_id: a.shop.id }]);
	}),
);
