const t = require("tap");
const { loadTestEnv, assertLocalOnly } = require("./support/local-guard");

loadTestEnv();
assertLocalOnly();

const fx = require("./support/fixtures");
const { sql, ownerWithShop, profissionalWithLogin, paymentMethodId, withFixtures } = require("./support/real-helpers");

t.setTimeout(120000);

const json = (res) => JSON.parse(res.payload);
const summaryUrl = (start, end, extra = "") => `/financial/summary?start_date=${start}&end_date=${end}${extra}`;

// Profissional sem login, com comissão definida, para os casos em que só o admin consulta.
async function profissionalWithCommission(ctx, shop, nome, comissao) {
	const profissional = await fx.createProfissional(ctx, { shopId: shop.id, nome });
	await sql("UPDATE profissionais SET comissao_percent = $2 WHERE id = $1", [profissional.id, comissao]);
	return profissional;
}

// Atendimento já pago gravado direto no banco (a rota de resumo é que está sob teste).
async function insertPaid(shopId, profissionalId, { methodId, total, fee = 0, net = total, date, time }) {
	return (
		await sql(
			`INSERT INTO agendamentos (negocio_id, profissional_id, cliente_nome, data, hora, valor_manual, total, status_atendimento,
			        status_pagamento, forma_pagamento_id, taxa_pagamento_valor, valor_liquido, data_pagamento)
			 VALUES ($1, $2, 'Cliente', $5, $6, $3, $3, 'concluido', 'pago', $4, $7, $8, $5) RETURNING id`,
			[shopId, profissionalId, total, methodId, date, time, fee, net],
		)
	)[0].id;
}

t.test("admin financial summary splits paid appointments by commission", (t) =>
	withFixtures(t, async (ctx, app) => {
		const a = await ownerWithShop(ctx, app, "Dono Resumo");
		const renan = await profissionalWithCommission(ctx, a.shop, "Renan", 50);
		const joao = await profissionalWithCommission(ctx, a.shop, "Joao", 60);
		const pix = await paymentMethodId(a.shop.id, "pix");
		const credit = await paymentMethodId(a.shop.id, "cartao_credito");
		// Datas diferentes para a ordem dos grupos (o financeiro ordena por data de pagamento) ser determinística.
		await insertPaid(a.shop.id, renan.id, { methodId: pix, total: 100, date: "2026-06-15", time: "10:00" });
		await insertPaid(a.shop.id, joao.id, { methodId: credit, total: 200, date: "2026-06-16", time: "10:00" });

		const res = await app.inject({ method: "GET", url: summaryUrl("2026-06-15", "2026-06-16"), headers: a.headers });
		t.equal(res.statusCode, 200);
		const summary = json(res);

		t.equal(summary.total_pago_geral, 300);
		t.equal(summary.total_profissionais, 170);
		t.equal(summary.total_negocio, 130);
		t.equal(summary.quantidade_atendimentos_pagos, 2);
		t.equal(summary.resumo_por_profissional.length, 2);
		t.equal(summary.resumo_por_profissional[0].parte_profissional, 50);
		t.equal(summary.resumo_por_profissional[1].parte_negocio, 80);
		t.equal(summary.resumo_por_forma_pagamento.length, 2);
		const [pixName] = await sql("SELECT nome FROM formas_pagamento WHERE id = $1", [pix]);
		t.same(summary.resumo_por_forma_pagamento[0], {
			forma_pagamento_id: pix,
			codigo: "pix",
			nome: pixName.nome,
			total_pago: 100,
			total_taxas: 0,
			total_liquido: 100,
			quantidade_atendimentos: 1,
		});
	}),
);

t.test("paid manual debt enters consolidated cash on payment date", (t) =>
	withFixtures(t, async (ctx, app) => {
		const a = await ownerWithShop(ctx, app, "Dono Dívida Manual");
		const renan = await profissionalWithCommission(ctx, a.shop, "Renan", 50);
		const pix = await paymentMethodId(a.shop.id, "pix");
		const insertDebt = async (descricao, dataDivida) =>
			(
				await sql(
					`INSERT INTO contas_receber (negocio_id, profissional_id, nome_cliente, descricao, valor, data_divida)
					 VALUES ($1, $2, 'Devedor', $3, 60, $4) RETURNING id`,
					[a.shop.id, renan.id, descricao, dataDivida],
				)
			)[0].id;
		const receive = (id, date) =>
			app.inject({ method: "POST", url: `/receivables/${id}/receive`, headers: a.headers, payload: { payment_method_id: pix, payment_date: date } });

		// Dívida antiga paga em 20/06 entra no caixa de 20/06; dívida de 20/06 paga só em 25/06 e dívida em aberto não entram.
		const paidInRange = await insertDebt("Paga no dia", "2026-06-01");
		const paidLater = await insertDebt("Paga depois", "2026-06-20");
		const stillOpen = await insertDebt("Em aberto", "2026-06-20");
		t.equal((await receive(paidInRange, "2026-06-20")).statusCode, 200);
		t.equal((await receive(paidLater, "2026-06-25")).statusCode, 200);

		t.same(
			await sql("SELECT status, data_pagamento::text AS data_pagamento, valor_liquido::float AS net FROM contas_receber WHERE id = $1", [paidInRange]),
			[{ status: "pago", data_pagamento: "2026-06-20", net: 60 }],
			"recebimento gravado no banco",
		);
		t.equal((await sql("SELECT status FROM contas_receber WHERE id = $1", [stillOpen]))[0].status, "aberto");

		const res = await app.inject({ method: "GET", url: summaryUrl("2026-06-20", "2026-06-20"), headers: a.headers });
		t.equal(res.statusCode, 200);
		const summary = json(res);
		t.equal(summary.total_pago_geral, 60);
		t.equal(summary.total_negocio, 30);
		t.equal(summary.total_profissionais, 30);
		t.equal(summary.quantidade_atendimentos_pagos, 1);
	}),
);

t.test("profissional financial summary only uses own profissional", (t) =>
	withFixtures(t, async (ctx, app) => {
		const a = await ownerWithShop(ctx, app, "Dono Profissional Próprio");
		const renan = await profissionalWithLogin(ctx, app, a.shop, "Renan");
		await sql("UPDATE profissionais SET comissao_percent = 50 WHERE id = $1", [renan.profissional.id]);
		const outro = await profissionalWithCommission(ctx, a.shop, "Outro", 50);
		const pix = await paymentMethodId(a.shop.id, "pix");
		await insertPaid(a.shop.id, renan.profissional.id, { methodId: pix, total: 80, date: "2026-06-15", time: "10:00" });
		await insertPaid(a.shop.id, outro.id, { methodId: pix, total: 500, date: "2026-06-15", time: "11:00" });

		const res = await app.inject({ method: "GET", url: summaryUrl("2026-06-15", "2026-06-15"), headers: renan.headers });
		t.equal(res.statusCode, 200);
		const summary = json(res);

		t.equal(summary.profissional_id, renan.profissional.id);
		t.equal(summary.total_pago, 80, "ignora o atendimento do outro profissional");
		t.equal(summary.parte_profissional, 40);
		t.equal(summary.parte_negocio, 40);
	}),
);

t.test("financial summary discounts card fees before commission split", (t) =>
	withFixtures(t, async (ctx, app) => {
		const a = await ownerWithShop(ctx, app, "Dono Taxa");
		const renan = await profissionalWithLogin(ctx, app, a.shop, "Renan");
		await sql("UPDATE profissionais SET comissao_percent = 50 WHERE id = $1", [renan.profissional.id]);
		const credit = await paymentMethodId(a.shop.id, "cartao_credito");
		await sql("UPDATE formas_pagamento SET taxa_percentual = 1.71 WHERE id = $1", [credit]);

		const create = await app.inject({
			method: "POST",
			url: "/agendamentos",
			headers: renan.headers,
			payload: { client_name: "Cliente cartão", day_key: "2026-06-15", time_slot: "10:00", value: 100, status: "paid", payment_method_id: credit },
		});
		t.equal(create.statusCode, 201);
		t.same(
			await sql("SELECT total::float AS total, taxa_pagamento_valor::float AS fee, valor_liquido::float AS net FROM agendamentos WHERE id = $1", [json(create).id]),
			[{ total: 100, fee: 1.71, net: 98.29 }],
			"taxa e líquido gravados pela rota real",
		);

		const res = await app.inject({ method: "GET", url: summaryUrl("2026-06-15", "2026-06-15"), headers: a.headers });
		t.equal(res.statusCode, 200);
		const summary = json(res);
		t.equal(summary.total_pago_geral, 100);
		t.equal(summary.total_taxas, 1.71);
		t.equal(summary.total_liquido, 98.29);
		t.equal(summary.total_profissionais, 49.15);
		t.equal(summary.total_negocio, 49.15);
		t.equal(summary.resumo_por_profissional[0].total_liquido, 98.29);
		t.equal(summary.resumo_por_forma_pagamento[0].total_taxas, 1.71);
		t.equal(summary.resumo_por_forma_pagamento[0].total_liquido, 98.29);
	}),
);

t.test("financial summary calculates consigned product payable and profit", (t) =>
	withFixtures(t, async (ctx, app) => {
		const a = await ownerWithShop(ctx, app, "Dono Consignado");
		const samuel = await profissionalWithLogin(ctx, app, a.shop, "Samuel");
		await sql("UPDATE profissionais SET comissao_percent = 50 WHERE id = $1", [samuel.profissional.id]);
		const pix = await paymentMethodId(a.shop.id, "pix");
		const [product] = await sql(
			`INSERT INTO produtos (negocio_id, nome, preco, tipo_compra, custo, fornecedor, comissao_venda_percentual, quantidade_estoque)
			 VALUES ($1, 'Pomada', 50, 'consignado', 30, 'Fornecedor A', 50, 10) RETURNING id`,
			[a.shop.id],
		);

		const create = await app.inject({
			method: "POST",
			url: "/agendamentos",
			headers: samuel.headers,
			payload: {
				client_name: "Cliente pomada",
				day_key: "2026-06-15",
				time_slot: "10:00",
				status: "paid",
				payment_method_id: pix,
				products: [{ id: product.id, name: "Pomada", price: 50, quantity: 2, purchase_type: "consignado", cost_price: 30, supplier_name: "Fornecedor A", seller_commission_percent: 50 }],
			},
		});
		t.equal(create.statusCode, 201);
		t.same(
			await sql(
				"SELECT quantidade, subtotal::float AS subtotal, tipo_compra, custo_unitario::float AS custo, fornecedor FROM agendamento_produtos WHERE agendamento_id = $1",
				[json(create).id],
			),
			[{ quantidade: 2, subtotal: 100, tipo_compra: "consignado", custo: 30, fornecedor: "Fornecedor A" }],
			"venda do produto gravada no banco",
		);

		const res = await app.inject({ method: "GET", url: summaryUrl("2026-06-15", "2026-06-15"), headers: a.headers });
		t.equal(res.statusCode, 200);
		const summary = json(res);
		const productSummary = summary.resumo_produtos;

		t.equal(productSummary.quantidade, 2);
		t.equal(productSummary.total_vendido, 100);
		t.equal(productSummary.total_custo, 60);
		t.equal(productSummary.total_lucro, 40);
		t.equal(productSummary.total_fornecedor_pagar, 60);
		t.equal(productSummary.total_comissao_profissionais, 20);
		t.equal(productSummary.total_lucro_negocio, 20);
		t.equal(summary.total_profissionais, 20);
		t.equal(summary.total_negocio, 20);
		t.same(productSummary.resumo_por_fornecedor[0], {
			fornecedor: "Fornecedor A",
			quantidade: 2,
			total_vendido: 100,
			total_custo: 60,
			total_lucro: 40,
			fornecedor_pagar: 60,
		});
		t.equal(productSummary.resumo_por_produto[0].nome, "Pomada");
	}),
);

t.test("product-only sale does not apply service commission to gross revenue", (t) =>
	withFixtures(t, async (ctx, app) => {
		const a = await ownerWithShop(ctx, app, "Dono Gel");
		const samuel = await profissionalWithLogin(ctx, app, a.shop, "Samuel");
		await sql("UPDATE profissionais SET comissao_percent = 50 WHERE id = $1", [samuel.profissional.id]);
		const pix = await paymentMethodId(a.shop.id, "pix");
		const [gel] = await sql(
			`INSERT INTO produtos (negocio_id, nome, preco, tipo_compra, custo, comissao_venda_percentual, quantidade_estoque)
			 VALUES ($1, 'Gel', 25, 'avista', 13, 0, 10) RETURNING id`,
			[a.shop.id],
		);

		const create = await app.inject({
			method: "POST",
			url: "/agendamentos",
			headers: samuel.headers,
			payload: {
				client_name: "Cliente gel",
				day_key: "2026-06-15",
				time_slot: "10:00",
				status: "paid",
				payment_method_id: pix,
				products: [{ id: gel.id, name: "Gel", price: 25, quantity: 1, cost_price: 13, seller_commission_percent: 0 }],
			},
		});
		t.equal(create.statusCode, 201);
		t.equal((await sql("SELECT total::float AS total FROM agendamentos WHERE id = $1", [json(create).id]))[0].total, 25);

		const res = await app.inject({ method: "GET", url: summaryUrl("2026-06-15", "2026-06-15"), headers: a.headers });
		t.equal(res.statusCode, 200);
		const summary = json(res);
		t.equal(summary.total_pago_geral, 25);
		t.equal(summary.total_profissionais, 0);
		t.equal(summary.total_negocio, 12);
		t.equal(summary.resumo_produtos.total_custo, 13);
	}),
);

t.test("profissional cannot request another profissional financial summary", (t) =>
	withFixtures(t, async (ctx, app) => {
		const a = await ownerWithShop(ctx, app, "Dono Proibido");
		const renan = await profissionalWithLogin(ctx, app, a.shop, "Renan");
		const outro = await profissionalWithCommission(ctx, a.shop, "Outro", 50);
		const pix = await paymentMethodId(a.shop.id, "pix");
		await insertPaid(a.shop.id, outro.id, { methodId: pix, total: 500, date: "2026-06-15", time: "11:00" });

		const res = await app.inject({ method: "GET", url: summaryUrl("2026-06-15", "2026-06-15", `&profissional_id=${outro.id}`), headers: renan.headers });
		t.equal(res.statusCode, 403);
		t.equal(json(res).code, "FINANCIAL_FORBIDDEN");
		t.notMatch(res.payload, /500/, "resposta não vaza o financeiro do outro profissional");
	}),
);

t.test("GET /financial/summary returns authenticated admin summary", (t) =>
	withFixtures(t, async (ctx, app) => {
		const a = await ownerWithShop(ctx, app, "Dono Rota");
		const renan = await profissionalWithCommission(ctx, a.shop, "Renan", 50);
		const pix = await paymentMethodId(a.shop.id, "pix");
		await insertPaid(a.shop.id, renan.id, { methodId: pix, total: 100, date: "2026-05-17", time: "10:00" });

		const res = await app.inject({ method: "GET", url: summaryUrl("2026-05-17", "2026-05-17"), headers: a.headers });
		t.equal(res.statusCode, 200);
		const body = json(res);
		t.equal(body.total_pago_geral, 100);
		t.equal(body.total_negocio, 50);
		t.equal(body.total_profissionais, 50);

		const semToken = await app.inject({ method: "GET", url: summaryUrl("2026-05-17", "2026-05-17") });
		t.equal(semToken.statusCode, 401, "sem login a rota recusa");
	}),
);
