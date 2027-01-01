const t = require("tap");
const { loadTestEnv, assertLocalOnly } = require("./support/local-guard");

loadTestEnv();
assertLocalOnly();

const { sql, ownerWithShop, profissionalWithLogin, paymentMethodId, withFixtures } = require("./support/real-helpers");

t.setTimeout(120000);

const json = (res) => JSON.parse(res.payload);
const SUMMARY = "/financial/summary?start_date=2026-06-15&end_date=2026-06-15";
// O financeiro agrupa pela data do pagamento, que ao marcar como pago vira "hoje" (São Paulo). Para o caso
// "pendente marcado como pago no mesmo dia", o atendimento é de hoje; sem simular relógio.
const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const SUMMARY_TODAY = `/financial/summary?start_date=${TODAY}&end_date=${TODAY}`;

// Negocio real com um profissional (usuário próprio, comissão 50%) logado como o Renan da spec.
async function setup(ctx, app) {
	const a = await ownerWithShop(ctx, app, "Dono Financeiro");
	const renan = await profissionalWithLogin(ctx, app, a.shop, "Renan");
	await sql("UPDATE profissionais SET comissao_percent = 50 WHERE id = $1", [renan.profissional.id]);
	return { ...a, renan };
}

t.test("paid appointment created from agenda enters same-day financial summary", (t) =>
	withFixtures(t, async (ctx, app) => {
		const s = await setup(ctx, app);
		const pix = await paymentMethodId(s.shop.id);
		const [service] = await sql("INSERT INTO servicos (negocio_id, nome, preco) VALUES ($1, 'Corte', 80) RETURNING id", [s.shop.id]);

		const createRes = await app.inject({
			method: "POST",
			url: "/agendamentos",
			headers: s.renan.headers,
			payload: {
				client_name: "Cliente pago",
				day_key: "2026-06-15",
				time_slot: "10:00",
				status: "paid",
				payment_method_id: pix,
				services: [{ id: service.id, name: "Corte", price: 80, quantity: 1 }],
			},
		});
		t.equal(createRes.statusCode, 201);
		const created = json(createRes);
		t.equal(created.status, "paid");
		t.equal(created.value, 80);

		t.same(
			await sql(
				`SELECT profissional_id, status_pagamento, total::float AS total, forma_pagamento_id, data_pagamento::text AS data_pagamento
				 FROM agendamentos WHERE id = $1`,
				[created.id],
			),
			[{ profissional_id: s.renan.profissional.id, status_pagamento: "pago", total: 80, forma_pagamento_id: pix, data_pagamento: "2026-06-15" }],
			"agendamento pago gravado no banco",
		);

		const financialRes = await app.inject({ method: "GET", url: SUMMARY, headers: s.renan.headers });
		t.equal(financialRes.statusCode, 200);
		const summary = json(financialRes);
		t.equal(summary.total_pago, 80);
		t.equal(summary.quantidade_atendimentos, 1);
	}),
);

t.test("pending appointment marked as paid enters same-day financial summary", (t) =>
	withFixtures(t, async (ctx, app) => {
		const s = await setup(ctx, app);
		const pix = await paymentMethodId(s.shop.id);

		const createRes = await app.inject({
			method: "POST",
			url: "/agendamentos",
			headers: s.renan.headers,
			payload: { client_name: "Cliente pendente", day_key: TODAY, time_slot: "11:00", value: 70 },
		});
		t.equal(createRes.statusCode, 201);
		const created = json(createRes);
		t.equal(created.status, "normal");

		const before = await app.inject({ method: "GET", url: SUMMARY_TODAY, headers: s.renan.headers });
		t.equal(json(before).quantidade_atendimentos, 0, "pendente ainda não entra no financeiro");

		const updateRes = await app.inject({
			method: "PATCH",
			url: `/agendamentos/${created.id}`,
			headers: s.renan.headers,
			payload: { status: "paid", payment_method_id: pix },
		});
		t.equal(updateRes.statusCode, 200);
		t.equal(json(updateRes).status, "paid");

		t.same(
			await sql("SELECT status_pagamento, total::float AS total, forma_pagamento_id FROM agendamentos WHERE id = $1", [created.id]),
			[{ status_pagamento: "pago", total: 70, forma_pagamento_id: pix }],
			"agendamento ficou pago no banco",
		);

		const financialRes = await app.inject({ method: "GET", url: SUMMARY_TODAY, headers: s.renan.headers });
		t.equal(financialRes.statusCode, 200);
		const summary = json(financialRes);
		t.equal(summary.total_pago, 70);
		t.equal(summary.quantidade_atendimentos, 1);
	}),
);
