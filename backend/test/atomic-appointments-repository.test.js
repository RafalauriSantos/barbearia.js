const t = require("tap");
const { loadTestEnv, assertLocalOnly } = require("./support/local-guard");

loadTestEnv();
assertLocalOnly();

const fx = require("./support/fixtures");
const { sql, withFixtures } = require("./support/real-helpers");
const repository = require("../src/repositories/appointmentsRepository");

t.setTimeout(120000);

// Negocio real com um serviço (R$ 40) e um produto (R$ 20, estoque 5) no catálogo.
async function setup(ctx) {
	const owner = await fx.createUser(ctx);
	const shop = await fx.createShop(ctx, { ownerId: owner.id });
	const profissional = await fx.createProfissional(ctx, { shopId: shop.id, userId: owner.id, cargo: "dono" });
	const [service] = await sql("INSERT INTO servicos (negocio_id, nome, preco) VALUES ($1, 'Corte', 40) RETURNING id", [shop.id]);
	const [product] = await sql("INSERT INTO produtos (negocio_id, nome, preco, quantidade_estoque) VALUES ($1, 'Gel', 20, 5) RETURNING id", [shop.id]);
	return { owner, shop, profissional, service, product, scope: { negocioId: shop.id, profissionalId: profissional.id, userId: owner.id } };
}

const stock = async (productId) => (await sql("SELECT quantidade_estoque AS n FROM produtos WHERE id = $1", [productId]))[0].n;
const countOf = async (table, id) => (await sql(`SELECT count(*)::int AS n FROM ${table} WHERE agendamento_id = $1`, [id]))[0].n;

t.test("appointment create saves appointment, services and products atomically", (t) =>
	withFixtures(t, async (ctx) => {
		const s = await setup(ctx);
		const created = await repository.create(
			{
				client_name: "Cliente",
				day_key: "2026-06-21",
				time_slot: "10:00",
				services: [{ id: s.service.id, quantity: 1, price: 40, name: "Corte" }],
				products: [{ id: s.product.id, quantity: 1, price: 20, name: "Gel" }],
			},
			s.scope,
		);

		t.equal(created.negocio_id, s.shop.id);
		t.equal(created.profissional_id, s.profissional.id);
		t.equal(created.services[0].id, s.service.id);
		t.equal(created.products[0].id, s.product.id);
		t.equal(await countOf("agendamento_servicos", created.id), 1);
		t.equal(await countOf("agendamento_produtos", created.id), 1);
		t.equal(Number((await sql("SELECT total FROM agendamentos WHERE id = $1", [created.id]))[0].total), 60);
		t.equal(await stock(s.product.id), 4, "estoque baixou na mesma operação");
	}),
);

t.test("appointment create with an invalid catalog item leaves nothing behind", (t) =>
	withFixtures(t, async (ctx) => {
		const s = await setup(ctx);
		const other = await setup(ctx);

		await t.rejects(
			repository.create(
				{
					client_name: "Cliente",
					day_key: "2026-06-21",
					time_slot: "10:00",
					services: [{ id: s.service.id, quantity: 1 }],
					products: [{ id: other.product.id, quantity: 1 }],
				},
				s.scope,
			),
			{ code: "CATALOG_ITEM_INVALID" },
		);
		t.same(await sql("SELECT id FROM agendamentos WHERE negocio_id = $1", [s.shop.id]), [], "nenhum agendamento parcial");
		t.equal(await stock(other.product.id), 5);
	}),
);

t.test("appointment update uses the same atomic save", (t) =>
	withFixtures(t, async (ctx) => {
		const s = await setup(ctx);
		const created = await repository.create(
			{
				client_name: "Cliente",
				day_key: "2026-06-21",
				time_slot: "10:00",
				services: [{ id: s.service.id, quantity: 1 }],
				products: [{ id: s.product.id, quantity: 1 }],
			},
			s.scope,
		);
		t.equal(await stock(s.product.id), 4);

		const updated = await repository.update(created.id, { status: "paid", products: [] }, { negocioId: s.shop.id, userId: s.owner.id });

		t.equal(updated.id, created.id);
		t.equal(updated.status, "paid");
		t.equal(await countOf("agendamento_produtos", created.id), 0, "produtos substituídos");
		t.equal(await countOf("agendamento_servicos", created.id), 1, "serviços não enviados ficam intactos");
		t.equal(await stock(s.product.id), 5, "estoque devolvido na mesma operação");
		t.equal((await sql("SELECT status_pagamento FROM agendamentos WHERE id = $1", [created.id]))[0].status_pagamento, "pago");
	}),
);

t.test("appointment delete uses one atomic delete", (t) =>
	withFixtures(t, async (ctx) => {
		const s = await setup(ctx);
		const created = await repository.create(
			{
				client_name: "Cliente",
				day_key: "2026-06-21",
				time_slot: "10:00",
				services: [{ id: s.service.id, quantity: 1 }],
				products: [{ id: s.product.id, quantity: 1 }],
			},
			s.scope,
		);

		t.equal(await repository.remove(created.id, { negocioId: s.shop.id }), true);

		t.same(await sql("SELECT id FROM agendamentos WHERE id = $1", [created.id]), []);
		t.equal(await countOf("agendamento_servicos", created.id), 0);
		t.equal(await countOf("agendamento_produtos", created.id), 0);
		t.equal(await stock(s.product.id), 5, "estoque devolvido");
	}),
);
