const t = require("tap");
const { loadTestEnv, assertLocalOnly } = require("./support/local-guard");

loadTestEnv();
assertLocalOnly();

const { sql, ownerWithShop, profissionalWithLogin, paymentMethodId, withFixtures } = require("./support/real-helpers");
const AuthService = require("../src/services/authService");
const AppointmentsService = require("../src/services/appointmentsService");

t.setTimeout(120000);

// Negocio real: dono (admin) e dois profissionais com usuário e login reais.
async function setup(ctx, app) {
	const a = await ownerWithShop(ctx, app, "Dono Agenda");
	const b1 = await profissionalWithLogin(ctx, app, a.shop, "Profissional 1");
	const b2 = await profissionalWithLogin(ctx, app, a.shop, "Profissional 2");
	return {
		...a,
		b1,
		b2,
		adminUser: await AuthService.getCurrentUser(a.owner.id),
		profissionalUser: await AuthService.getCurrentUser(b1.user.id),
	};
}

const rows = (shopId) => sql("SELECT id, profissional_id FROM agendamentos WHERE negocio_id = $1 ORDER BY hora, id", [shopId]);
const row = async (id) =>
	(
		await sql(
			`SELECT negocio_id, profissional_id, status_pagamento, total::float AS total, forma_pagamento_id,
				taxa_pagamento_percentual::float AS taxa_pct, taxa_pagamento_valor::float AS taxa_valor,
				valor_liquido::float AS liquido, data_pagamento::text AS data_pagamento
			 FROM agendamentos WHERE id = $1`,
			[id],
		)
	)[0];

t.test("admin appointment list respects shop and optional profissional filter", (t) =>
	withFixtures(t, async (ctx, app) => {
		const s = await setup(ctx, app);
		const other = await ownerWithShop(ctx, app, "Dono Vizinho");
		const otherProfissional = (await profissionalWithLogin(ctx, app, other.shop, "Profissional Vizinho")).profissional;

		const a1 = await AppointmentsService.createAppointment({ client_name: "C1", day_key: "2026-05-17", time_slot: "10:00" }, s.profissionalUser);
		const a2 = await AppointmentsService.createAppointment(
			{ client_name: "C2", day_key: "2026-05-17", time_slot: "11:00", profissional_id: s.b2.profissional.id },
			s.adminUser,
		);
		await AppointmentsService.createAppointment({ client_name: "C3", day_key: "2026-05-18", time_slot: "10:00", profissional_id: s.b2.profissional.id }, s.adminUser);
		await sql(
			"INSERT INTO agendamentos (negocio_id, profissional_id, cliente_nome, data, hora) VALUES ($1, $2, 'Vizinho', '2026-05-17', '10:00')",
			[other.shop.id, otherProfissional.id],
		);

		const filtered = await AppointmentsService.listAppointments({ data: "2026-05-17", profissional_id: s.b2.profissional.id }, s.adminUser);
		t.same(filtered.map((a) => a.id), [a2.id], "só o atendimento do profissional 2 no dia");
		t.equal(filtered[0].negocio_id, s.shop.id);

		const all = await AppointmentsService.listAppointments({ data: "2026-05-17" }, s.adminUser);
		t.same(all.map((a) => a.id).sort(), [a1.id, a2.id].sort(), "sem filtro de profissional: todos do negocio, nenhum do vizinho");

		await t.rejects(
			AppointmentsService.listAppointments({ data: "2026-05-17", profissional_id: otherProfissional.id }, s.adminUser),
			{ status: 403, code: "PROFISSIONAL_FORBIDDEN" },
			"profissional de outro negocio não pode ser filtrado",
		);
	}),
);

t.test("profissional appointment list ignores requested profissional and uses own profissional", (t) =>
	withFixtures(t, async (ctx, app) => {
		const s = await setup(ctx, app);
		const own = await AppointmentsService.createAppointment({ client_name: "Meu", day_key: "2026-05-17", time_slot: "10:00" }, s.profissionalUser);
		await AppointmentsService.createAppointment(
			{ client_name: "Do outro", day_key: "2026-05-17", time_slot: "11:00", profissional_id: s.b2.profissional.id },
			s.adminUser,
		);

		const list = await AppointmentsService.listAppointments({ data: "2026-05-17", profissional_id: s.b2.profissional.id }, s.profissionalUser);

		t.same(list.map((a) => a.id), [own.id], "volta só os do próprio profissional, mesmo pedindo o profissional 2");
		t.equal(list[0].profissional_id, s.b1.profissional.id);
		t.equal(list[0].negocio_id, s.shop.id);
	}),
);

t.test("profissional create ignores payload profissional and uses own profissional", (t) =>
	withFixtures(t, async (ctx, app) => {
		const s = await setup(ctx, app);

		const created = await AppointmentsService.createAppointment(
			{ client_name: "Cliente", day_key: "2026-05-17", time_slot: "10:00", profissional_id: s.b2.profissional.id },
			s.profissionalUser,
		);

		t.equal(created.profissional_id, s.b1.profissional.id);
		const saved = await row(created.id);
		t.equal(saved.profissional_id, s.b1.profissional.id, "gravado com o profissional do usuário, não o do payload");
		t.equal(saved.negocio_id, s.shop.id);
		t.equal((await rows(s.shop.id)).length, 1);
	}),
);

t.test("fiado appointment delegates financial sync to atomic repository", (t) =>
	withFixtures(t, async (ctx, app) => {
		const s = await setup(ctx, app);

		const result = await AppointmentsService.createAppointment(
			{ client_name: "Cliente Fiado", status: "fiado", data: "2026-06-20", hora: "14:00", value: 90 },
			s.profissionalUser,
		);

		t.ok(result.id);
		t.equal(result.status, "fiado");
		t.equal(result.negocio_id, s.shop.id);
		t.equal(result.profissional_id, s.b1.profissional.id);
		const saved = await row(result.id);
		t.equal(saved.status_pagamento, "fiado");
		const receivables = await sql(
			"SELECT valor::float AS valor, status, profissional_id, criado_por_usuario_id FROM contas_receber WHERE agendamento_id = $1",
			[result.id],
		);
		t.equal(receivables.length, 1, "a conta a receber nasce na mesma operação atômica, uma só");
		t.equal(receivables[0].valor, 90);
		t.equal(receivables[0].status, "aberto");
		t.equal(receivables[0].profissional_id, s.b1.profissional.id);
		t.equal(receivables[0].criado_por_usuario_id, s.b1.user.id, "autoria do usuário logado gravada pelo contexto");
	}),
);

t.test("appointment creation rejects an occupied profissional time", (t) =>
	withFixtures(t, async (ctx, app) => {
		const s = await setup(ctx, app);
		await AppointmentsService.createAppointment({ client_name: "Primeiro", data: "2026-06-20", hora: "14:00" }, s.profissionalUser);

		await t.rejects(
			AppointmentsService.createAppointment({ client_name: "Cliente", data: "2026-06-20", hora: "14:00" }, s.profissionalUser),
			{ status: 409, code: "APPOINTMENT_CONFLICT" },
		);
		t.equal((await rows(s.shop.id)).length, 1, "o segundo não foi criado");
	}),
);

t.test("profissional cannot update another profissional appointment", (t) =>
	withFixtures(t, async (ctx, app) => {
		const s = await setup(ctx, app);
		const appt = await AppointmentsService.createAppointment(
			{ client_name: "Do outro", day_key: "2026-05-17", time_slot: "10:00", value: 80, profissional_id: s.b2.profissional.id },
			s.adminUser,
		);
		const before = await row(appt.id);

		await t.rejects(AppointmentsService.updateAppointment(appt.id, { value: 50 }, s.profissionalUser), { status: 403, code: "APPOINTMENT_FORBIDDEN" });
		t.same(await row(appt.id), before, "nada mudou no banco");
	}),
);

t.test("paid appointment stores payment fee snapshot from method", (t) =>
	withFixtures(t, async (ctx, app) => {
		const s = await setup(ctx, app);
		const other = await ownerWithShop(ctx, app, "Dono Vizinho");
		const method = await paymentMethodId(s.shop.id, "cartao_credito");
		await sql("UPDATE formas_pagamento SET taxa_percentual = 1.71 WHERE id = $1", [method]);
		const appt = await AppointmentsService.createAppointment(
			{ client_name: "Cliente", day_key: "2026-06-20", time_slot: "10:00", value: 100 },
			s.profissionalUser,
		);

		const updated = await AppointmentsService.updateAppointment(appt.id, { status: "paid", payment_method_id: method }, s.profissionalUser);

		t.equal(updated.payment_method_id, method);
		t.equal(updated.payment_fee_percent, 1.71);
		t.equal(updated.payment_fee_value, 1.71);
		t.equal(updated.net_value, 98.29);
		const saved = await row(appt.id);
		t.equal(saved.forma_pagamento_id, method);
		t.equal(saved.taxa_pct, 1.71);
		t.equal(saved.taxa_valor, 1.71);
		t.equal(saved.liquido, 98.29);

		// O método é buscado no contexto do negocio do usuário: o de outro negocio é recusado.
		const foreignMethod = await paymentMethodId(other.shop.id, "cartao_credito");
		const second = await AppointmentsService.createAppointment({ client_name: "Outro", day_key: "2026-06-20", time_slot: "11:00", value: 100 }, s.profissionalUser);
		await t.rejects(
			AppointmentsService.updateAppointment(second.id, { status: "paid", payment_method_id: foreignMethod }, s.profissionalUser),
			{ status: 400, code: "PAYMENT_METHOD_INVALID" },
			"forma de pagamento de outro negocio não vale",
		);
		t.equal((await row(second.id)).status_pagamento, "pendente");
	}),
);

t.test("appointment rejects catalog items outside the authenticated shop", (t) =>
	withFixtures(t, async (ctx, app) => {
		const s = await setup(ctx, app);
		const other = await ownerWithShop(ctx, app, "Dono Vizinho");
		const [foreign] = await sql("INSERT INTO servicos (negocio_id, nome, preco) VALUES ($1, 'Invasao', 1) RETURNING id", [other.shop.id]);

		await t.rejects(
			AppointmentsService.createAppointment(
				{
					client_name: "Cliente",
					day_key: "2026-06-21",
					time_slot: "10:00",
					services: [{ id: foreign.id, name: "Invasao", price: 1, quantity: 1 }],
				},
				s.profissionalUser,
			),
			{ status: 400, code: "CATALOG_ITEM_INVALID" },
		);
		t.equal((await rows(s.shop.id)).length, 0, "nenhum atendimento criado");
	}),
);

t.test("appointment uses canonical product financial fields from the shop catalog", (t) =>
	withFixtures(t, async (ctx, app) => {
		const s = await setup(ctx, app);
		const [product] = await sql(
			`INSERT INTO produtos (negocio_id, nome, preco, tipo_compra, custo, fornecedor, comissao_venda_percentual, quantidade_estoque)
			 VALUES ($1, 'Pomada oficial', 35, 'consignado', 18, 'Fornecedor oficial', 20, 5) RETURNING id`,
			[s.shop.id],
		);

		const created = await AppointmentsService.createAppointment(
			{
				client_name: "Cliente",
				day_key: "2026-06-21",
				time_slot: "11:00",
				products: [
					{
						id: product.id,
						name: "Produto adulterado",
						price: 0.01,
						quantity: 2,
						purchase_type: "avista",
						cost_price: 0,
						seller_commission_percent: 0,
					},
				],
			},
			s.profissionalUser,
		);

		t.same(created.products, [
			{
				id: product.id,
				catalog_id: product.id,
				name: "Pomada oficial",
				price: 35,
				quantity: 2,
				purchase_type: "consignado",
				cost_price: 18,
				supplier_name: "Fornecedor oficial",
				seller_commission_percent: 20,
			},
		]);
		t.equal(created.value, 70, "total vem do preço do catálogo");
		const [item] = await sql(
			`SELECT nome_produto, preco_unitario::float AS preco, quantidade, tipo_compra, custo_unitario::float AS custo, fornecedor, comissao_venda_percentual::float AS comissao
			 FROM agendamento_produtos WHERE agendamento_id = $1`,
			[created.id],
		);
		t.same(item, { nome_produto: "Pomada oficial", preco: 35, quantidade: 2, tipo_compra: "consignado", custo: 18, fornecedor: "Fornecedor oficial", comissao: 20 });
	}),
);

t.test("paid appointment requires payment method", (t) =>
	withFixtures(t, async (ctx, app) => {
		const s = await setup(ctx, app);
		const appt = await AppointmentsService.createAppointment({ client_name: "Cliente", day_key: "2026-06-20", time_slot: "10:00", value: 100 }, s.profissionalUser);
		const before = await row(appt.id);

		await t.rejects(AppointmentsService.updateAppointment(appt.id, { status: "paid" }, s.profissionalUser), { status: 400, code: "PAYMENT_METHOD_REQUIRED" });
		t.same(await row(appt.id), before, "agendamento segue como estava no banco");
	}),
);

t.test("new backdated paid appointment uses appointment date as payment date", (t) =>
	withFixtures(t, async (ctx, app) => {
		const s = await setup(ctx, app);
		const pix = await paymentMethodId(s.shop.id, "pix");

		const created = await AppointmentsService.createAppointment(
			{ client_name: "Cliente retroativo", day_key: "2026-06-15", time_slot: "10:00", value: 50, status: "paid", payment_method_id: pix },
			s.profissionalUser,
		);

		t.equal(created.payment_date, "2026-06-15");
		const saved = await row(created.id);
		t.equal(saved.data_pagamento, "2026-06-15", "data de pagamento gravada é a do atendimento");
		t.equal(saved.status_pagamento, "pago");
		t.equal(saved.negocio_id, s.shop.id);
		t.equal(saved.profissional_id, s.b1.profissional.id);
	}),
);

t.test("appointment delete relies on the atomic repository cleanup", (t) =>
	withFixtures(t, async (ctx, app) => {
		const s = await setup(ctx, app);
		const pix = await paymentMethodId(s.shop.id, "pix");
		const [product] = await sql(
			`INSERT INTO produtos (negocio_id, nome, preco, tipo_compra, custo, fornecedor, quantidade_estoque)
			 VALUES ($1, 'Gel', 25, 'consignado', 13, 'Gerson', 5) RETURNING id`,
			[s.shop.id],
		);
		const appt = await AppointmentsService.createAppointment(
			{ client_name: "Cliente", day_key: "2026-06-20", time_slot: "10:00", status: "paid", payment_method_id: pix, products: [{ id: product.id, quantity: 2 }] },
			s.profissionalUser,
		);
		const payable = () => sql("SELECT status FROM contas_pagar_fornecedores WHERE produto_id = $1", [product.id]);
		const stock = async () => (await sql("SELECT quantidade_estoque AS n FROM produtos WHERE id = $1", [product.id]))[0].n;
		t.same(await payable(), [{ status: "aberto" }], "conta a pagar ao fornecedor criada pelo fluxo atômico");
		t.equal(await stock(), 3);

		t.equal(await AppointmentsService.deleteAppointment(appt.id, s.profissionalUser), true);

		t.same(await rows(s.shop.id), [], "atendimento removido");
		t.same(await payable(), [{ status: "cancelado" }], "conta a pagar cancelada pela própria exclusão atômica");
		t.equal(await stock(), 5, "estoque devolvido");
	}),
);

t.test("paid appointment item update reuses payment method and recalculates value", (t) =>
	withFixtures(t, async (ctx, app) => {
		const s = await setup(ctx, app);
		const pix = await paymentMethodId(s.shop.id, "pix");
		const [service] = await sql("INSERT INTO servicos (negocio_id, nome, preco) VALUES ($1, 'Corte', 80) RETURNING id", [s.shop.id]);
		const [product] = await sql(
			`INSERT INTO produtos (negocio_id, nome, preco, tipo_compra, custo, fornecedor, quantidade_estoque)
			 VALUES ($1, 'Gel', 25, 'consignado', 13, 'Gerson', 5) RETURNING id`,
			[s.shop.id],
		);
		const appt = await AppointmentsService.createAppointment({ client_name: "Cliente", day_key: "2026-06-20", time_slot: "10:00", value: 100 }, s.profissionalUser);
		// Como no cenário original: atendimento ainda "normal" que já carrega a forma de pagamento.
		await sql("UPDATE agendamentos SET forma_pagamento_id = $1 WHERE id = $2", [pix, appt.id]);

		const updated = await AppointmentsService.updateAppointment(
			appt.id,
			{
				value: 105,
				services: [{ id: service.id, name: "Corte", price: 80, quantity: 1 }],
				products: [{ id: product.id, name: "Gel", price: 25, quantity: 1, purchase_type: "consignado", cost_price: 13, supplier_name: "Gerson" }],
			},
			s.profissionalUser,
		);

		t.equal(updated.value, 105);
		const saved = await row(appt.id);
		t.equal(saved.total, 105);
		t.equal(saved.forma_pagamento_id, pix, "forma de pagamento mantida");
		t.equal(saved.status_pagamento, "pendente");
		t.equal((await sql("SELECT count(*)::int AS n FROM agendamento_servicos WHERE agendamento_id = $1", [appt.id]))[0].n, 1);
		t.equal((await sql("SELECT count(*)::int AS n FROM agendamento_produtos WHERE agendamento_id = $1", [appt.id]))[0].n, 1);
	}),
);
