const t = require("tap");
const { loadTestEnv, assertLocalOnly } = require("./support/local-guard");

loadTestEnv();
assertLocalOnly();

const { sql, ownerWithShop, profissionalWithLogin, paymentMethodId, withFixtures } = require("./support/real-helpers");

t.setTimeout(120000);

const json = (res) => JSON.parse(res.payload);
const insertClient = async (shopId, profissionalId, nome) =>
	(await sql("INSERT INTO clientes (negocio_id, profissional_id, nome) VALUES ($1, $2, $3) RETURNING id", [shopId, profissionalId, nome]))[0].id;
const ownerProfissionalId = async (shopId) => (await sql("SELECT id FROM profissionais WHERE negocio_id = $1 AND cargo = 'dono'", [shopId]))[0].id;

// Dono com negocio e dois profissionais reais (cada um com login), cada qual com um cliente fixo.
async function setupClients(ctx, app) {
	const a = await ownerWithShop(ctx, app, "Dono Clientes");
	const b1 = await profissionalWithLogin(ctx, app, a.shop, "Profissional Um");
	const b2 = await profissionalWithLogin(ctx, app, a.shop, "Profissional Dois");
	const c1 = await insertClient(a.shop.id, b1.profissional.id, "Cliente do Um");
	const c2 = await insertClient(a.shop.id, b2.profissional.id, "Cliente do Dois");
	return { ...a, b1, b2, c1, c2 };
}

t.test("profissional only lists clients assigned to their own profile", (t) =>
	withFixtures(t, async (ctx, app) => {
		const s = await setupClients(ctx, app);

		// Pede explicitamente o profissional do outro: o servidor deve ignorar e devolver só os dele.
		const res = await app.inject({ method: "GET", url: `/clients/fixed?profissional_id=${s.b2.profissional.id}`, headers: s.b1.headers });
		t.equal(res.statusCode, 200);
		t.same(json(res).map((c) => c.id), [s.c1], "profissional vê só o cliente atribuído ao próprio perfil");
	}),
);

t.test("paid fixed-client cut creates one linked paid appointment", (t) =>
	withFixtures(t, async (ctx, app) => {
		const s = await setupClients(ctx, app);
		const pix = await paymentMethodId(s.shop.id);

		const res = await app.inject({
			method: "POST",
			url: `/clients/fixed/${s.c1}/usos`,
			headers: s.b1.headers,
			payload: { date: "2026-06-15", time: "09:30", value: 45, status: "paid", payment_method_id: pix, payment_date: "2026-06-15" },
		});
		t.equal(res.statusCode, 201);

		const appts = await sql(
			`SELECT id, cliente_nome, cliente_id, profissional_id, data::text AS data, hora::text AS hora, total::float AS total,
			        status_pagamento, forma_pagamento_id, data_pagamento::text AS data_pagamento, prazo_fiado_data, observacoes
			 FROM agendamentos WHERE negocio_id = $1`,
			[s.shop.id],
		);
		t.equal(appts.length, 1, "exatamente um agendamento criado");
		t.same(
			{ ...appts[0], id: undefined },
			{
				id: undefined,
				cliente_nome: "Cliente do Um",
				cliente_id: s.c1,
				profissional_id: s.b1.profissional.id,
				data: "2026-06-15",
				hora: "09:30:00",
				total: 45,
				status_pagamento: "pago",
				forma_pagamento_id: pix,
				data_pagamento: "2026-06-15",
				prazo_fiado_data: null,
				observacoes: null,
			},
		);
		const cuts = await sql("SELECT agendamento_id, pago FROM cliente_usos WHERE cliente_id = $1", [s.c1]);
		t.same(cuts, [{ agendamento_id: appts[0].id, pago: true }], "corte vinculado ao agendamento e marcado como pago");
	}),
);

t.test("receiving a fixed-client cut updates its linked appointment", (t) =>
	withFixtures(t, async (ctx, app) => {
		const s = await setupClients(ctx, app);
		const pix = await paymentMethodId(s.shop.id);

		const created = await app.inject({
			method: "POST",
			url: `/clients/fixed/${s.c1}/usos`,
			headers: s.b1.headers,
			payload: { date: "2026-06-15", time: "09:30", value: 45, status: "normal" },
		});
		t.equal(created.statusCode, 201);
		const [cut] = await sql("SELECT id, agendamento_id, pago FROM cliente_usos WHERE cliente_id = $1", [s.c1]);
		t.equal(cut.pago, false);

		const res = await app.inject({
			method: "PUT",
			url: `/clients/fixed/${s.c1}/usos/${cut.id}`,
			headers: s.b1.headers,
			payload: { status: "paid", payment_method_id: pix, payment_date: "2026-06-20" },
		});
		t.equal(res.statusCode, 200);

		t.same(
			await sql("SELECT status_pagamento, forma_pagamento_id, data_pagamento::text AS data_pagamento FROM agendamentos WHERE id = $1", [cut.agendamento_id]),
			[{ status_pagamento: "pago", forma_pagamento_id: pix, data_pagamento: "2026-06-20" }],
			"agendamento vinculado ficou pago com a forma e a data informadas",
		);
		t.same(
			await sql("SELECT agendamento_id, pago FROM cliente_usos WHERE id = $1", [cut.id]),
			[{ agendamento_id: cut.agendamento_id, pago: true }],
			"corte segue ligado ao mesmo agendamento e pago",
		);
		t.equal((await sql("SELECT count(*)::int AS n FROM agendamentos WHERE negocio_id = $1", [s.shop.id]))[0].n, 1, "nenhum agendamento extra");
	}),
);

t.test("admin can list all clients or filter one profissional", (t) =>
	withFixtures(t, async (ctx, app) => {
		const s = await setupClients(ctx, app);

		const all = await app.inject({ method: "GET", url: "/clients/fixed", headers: s.headers });
		t.equal(all.statusCode, 200);
		t.same(json(all).map((c) => c.id).sort(), [s.c1, s.c2].sort(), "admin vê todos os clientes do negocio");

		const one = await app.inject({ method: "GET", url: `/clients/fixed?profissional_id=${s.b2.profissional.id}`, headers: s.headers });
		t.equal(one.statusCode, 200);
		t.same(json(one).map((c) => c.id), [s.c2], "admin filtra um profissional");
	}),
);

t.test("manual debt payment stores fee snapshot and becomes cash only once", (t) =>
	withFixtures(t, async (ctx, app) => {
		const a = await ownerWithShop(ctx, app, "Dono Dívida");
		const card = await paymentMethodId(a.shop.id, "cartao_credito");
		await sql("UPDATE formas_pagamento SET taxa_percentual = 2.5 WHERE id = $1", [card]);
		const [debt] = await sql(
			"INSERT INTO contas_receber (negocio_id, nome_cliente, descricao, valor, data_divida) VALUES ($1, 'Devedor', 'Dívida manual', 100, '2026-06-10') RETURNING id",
			[a.shop.id],
		);
		const state = async () =>
			(
				await sql(
					`SELECT status, forma_pagamento_id, taxa_pagamento_percentual::float AS pct, taxa_pagamento_valor::float AS fee,
					        valor_liquido::float AS net, data_pagamento::text AS data_pagamento
					 FROM contas_receber WHERE id = $1`,
					[debt.id],
				)
			)[0];
		const receive = () =>
			app.inject({
				method: "POST",
				url: `/receivables/${debt.id}/receive`,
				headers: a.headers,
				payload: { payment_method_id: card, payment_date: "2026-06-20" },
			});

		const first = await receive();
		t.equal(first.statusCode, 200);
		const expected = { status: "pago", forma_pagamento_id: card, pct: 2.5, fee: 2.5, net: 97.5, data_pagamento: "2026-06-20" };
		t.same(await state(), expected, "snapshot da taxa gravado no banco");

		// A taxa muda depois do recebimento: um segundo recebimento não pode refazer o cálculo.
		await sql("UPDATE formas_pagamento SET taxa_percentual = 10 WHERE id = $1", [card]);
		const second = await receive();
		t.equal(second.statusCode, 200);
		t.equal(json(first).status, "pago");
		t.equal(json(second).status, "pago");
		t.same(await state(), expected, "segundo recebimento não altera o snapshot");
		t.equal(
			(await sql("SELECT count(*)::int AS n FROM audit_logs WHERE negocio_id = $1 AND action = 'RECEIVABLE_RECEIVED'", [a.shop.id]))[0].n,
			1,
			"o recebimento entrou no caixa uma única vez",
		);
	}),
);

t.test("appointment debt is paid through the appointment and keeps one source of truth", (t) =>
	withFixtures(t, async (ctx, app) => {
		const a = await ownerWithShop(ctx, app, "Dono Fiado");
		const pix = await paymentMethodId(a.shop.id);

		const created = await app.inject({
			method: "POST",
			url: "/agendamentos",
			headers: a.headers,
			payload: { client_name: "Cliente fiado", day_key: "2026-06-15", time_slot: "14:00", value: 75, status: "fiado" },
		});
		t.equal(created.statusCode, 201);
		const appointmentId = json(created).id;
		const [debt] = await sql("SELECT id, status, valor::float AS valor FROM contas_receber WHERE agendamento_id = $1", [appointmentId]);
		t.same({ status: debt.status, valor: debt.valor }, { status: "aberto", valor: 75 }, "agendamento fiado gerou cobrança aberta");

		// Cobrança de agendamento não pode ser editada direto (fonte única é o agendamento).
		const edit = await app.inject({ method: "PUT", url: `/receivables/${debt.id}`, headers: a.headers, payload: { value: 80 } });
		t.equal(edit.statusCode, 409);
		t.equal(json(edit).code, "APPOINTMENT_RECEIVABLE");
		t.equal((await sql("SELECT valor::float AS valor FROM contas_receber WHERE id = $1", [debt.id]))[0].valor, 75, "valor da cobrança intacto");

		const res = await app.inject({
			method: "POST",
			url: `/receivables/${debt.id}/receive`,
			headers: a.headers,
			payload: { payment_method_id: pix, payment_date: "2026-06-20" },
		});
		t.equal(res.statusCode, 200);
		t.equal(json(res).status, "pago");
		t.same(
			await sql("SELECT status_pagamento, forma_pagamento_id, data_pagamento::text AS data_pagamento FROM agendamentos WHERE id = $1", [appointmentId]),
			[{ status_pagamento: "pago", forma_pagamento_id: pix, data_pagamento: "2026-06-20" }],
			"o pagamento passou pelo agendamento",
		);
		t.same(
			await sql("SELECT status, forma_pagamento_id, data_pagamento::text AS data_pagamento FROM contas_receber WHERE id = $1", [debt.id]),
			[{ status: "pago", forma_pagamento_id: pix, data_pagamento: "2026-06-20" }],
			"cobrança refletiu o agendamento pago",
		);
		t.equal((await sql("SELECT count(*)::int AS n FROM contas_receber WHERE negocio_id = $1", [a.shop.id]))[0].n, 1, "continua uma única cobrança");
	}),
);
