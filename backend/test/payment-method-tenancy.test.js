const t = require("tap");
const { loadTestEnv, assertLocalOnly } = require("./support/local-guard");

loadTestEnv();
assertLocalOnly();

const { sql, ownerWithShop, withFixtures } = require("./support/real-helpers");

t.setTimeout(120000);

t.test("payment method listing is scoped to the authenticated shop", (t) =>
	withFixtures(t, async (ctx, app) => {
		const a = await ownerWithShop(ctx, app, "Dono A");
		const b = await ownerWithShop(ctx, app, "Dono B");

		const res = await app.inject({ method: "GET", url: "/payment-methods", headers: a.headers });
		t.equal(res.statusCode, 200);
		const methods = JSON.parse(res.payload);
		t.ok(methods.length > 0, "a barbearia nova tem formas de pagamento padrão");
		t.ok(methods.every((m) => m.barbearia_id === a.shop.id), "só formas da barbearia autenticada");

		const bIds = (await sql("SELECT id FROM formas_pagamento WHERE barbearia_id = $1", [b.shop.id])).map((r) => r.id);
		t.ok(bIds.length > 0);
		t.notOk(methods.some((m) => bIds.includes(m.id)), "nenhuma forma da outra barbearia");
	}),
);

t.test("payment method update cannot leave the authenticated shop", (t) =>
	withFixtures(t, async (ctx, app) => {
		const a = await ownerWithShop(ctx, app, "Dono A");
		const b = await ownerWithShop(ctx, app, "Dono B");
		const [own] = await sql("SELECT id FROM formas_pagamento WHERE barbearia_id = $1 LIMIT 1", [a.shop.id]);
		const [other] = await sql("SELECT id, taxa_percentual FROM formas_pagamento WHERE barbearia_id = $1 LIMIT 1", [b.shop.id]);

		const ok = await app.inject({ method: "PATCH", url: `/payment-methods/${own.id}`, headers: a.headers, payload: { fee_percent: 1.5 } });
		t.equal(ok.statusCode, 200);
		t.equal(JSON.parse(ok.payload).fee_percent, 1.5);
		t.equal(Number((await sql("SELECT taxa_percentual FROM formas_pagamento WHERE id = $1", [own.id]))[0].taxa_percentual), 1.5);

		const cross = await app.inject({ method: "PATCH", url: `/payment-methods/${other.id}`, headers: a.headers, payload: { fee_percent: 9 } });
		t.equal(cross.statusCode, 404, "forma de outra barbearia não é encontrada");
		const [after] = await sql("SELECT taxa_percentual FROM formas_pagamento WHERE id = $1", [other.id]);
		t.equal(Number(after.taxa_percentual), Number(other.taxa_percentual), "forma da outra barbearia segue intacta");
	}),
);
