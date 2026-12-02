const t = require("tap");
const { loadTestEnv, assertLocalOnly } = require("./support/local-guard");

loadTestEnv();
assertLocalOnly();

const { sql, ownerWithShop, barberWithLogin, paymentMethodId, withFixtures } = require("./support/real-helpers");
const AuthService = require("../src/services/authService");
const ServicesService = require("../src/services/servicesService");
const ProductsService = require("../src/services/productsService");
const ExpensesService = require("../src/services/expensesService");
const ReceivablesService = require("../src/services/receivablesService");
const AppointmentsService = require("../src/services/appointmentsService");

t.setTimeout(120000);

// Barbearia real: dono (admin) e barbeiro (usuário próprio) com login real, mais um registro de cada
// recurso protegido para provar, pelo banco, que a negativa não alterou nada.
async function setup(ctx, app) {
	const a = await ownerWithShop(ctx, app, "Dono RBAC");
	const b = await barberWithLogin(ctx, app, a.shop, "Barbeiro RBAC");
	const shopId = a.shop.id;
	const [service] = await sql("INSERT INTO servicos (barbearia_id, nome, preco) VALUES ($1, 'Corte', 50) RETURNING id", [shopId]);
	const [product] = await sql("INSERT INTO produtos (barbearia_id, nome, preco) VALUES ($1, 'Pomada', 30) RETURNING id", [shopId]);
	const [expense] = await sql("INSERT INTO despesas (barbearia_id, descricao, valor, data) VALUES ($1, 'Energia', 150, '2026-06-15') RETURNING id", [shopId]);
	const [receivable] = await sql(
		"INSERT INTO contas_receber (barbearia_id, nome_cliente, descricao, valor, data_divida) VALUES ($1, 'Cliente', 'Cobrança', 50, '2026-06-15') RETURNING id",
		[shopId],
	);
	return {
		...a,
		barber: b,
		adminUser: await AuthService.getCurrentUser(a.owner.id),
		barberUser: await AuthService.getCurrentUser(b.user.id),
		service,
		product,
		expense,
		receivable,
	};
}

// Estado dos recursos protegidos; deve ser idêntico antes e depois das tentativas negadas.
const snapshot = async (s) => ({
	servicos: await sql("SELECT id, nome, preco::float AS preco FROM servicos WHERE barbearia_id = $1 ORDER BY id", [s.shop.id]),
	produtos: await sql("SELECT id, nome, preco::float AS preco FROM produtos WHERE barbearia_id = $1 ORDER BY id", [s.shop.id]),
	despesas: await sql("SELECT id, descricao, valor::float AS valor FROM despesas WHERE barbearia_id = $1 ORDER BY id", [s.shop.id]),
	contas_receber: await sql("SELECT id, valor::float AS valor, status FROM contas_receber WHERE barbearia_id = $1 ORDER BY id", [s.shop.id]),
});

t.test("RBAC 403 Restrictions & Paid Appointment Immutability Suite", async (t) => {
	t.test("servicesService blocks non-admin users (HTTP 403 SERVICES_FORBIDDEN)", (t) =>
		withFixtures(t, async (ctx, app) => {
			const s = await setup(ctx, app);
			t.equal(s.barberUser.role, "barbeiro");
			const before = await snapshot(s);

			await t.rejects(
				ServicesService.createService({ name: "Corte", price: 50 }, s.barberUser),
				{ status: 403, code: "SERVICES_FORBIDDEN" },
				"createService rejects non-admin with 403",
			);
			await t.rejects(
				ServicesService.updateService(s.service.id, { price: 60 }, s.barberUser),
				{ status: 403, code: "SERVICES_FORBIDDEN" },
				"updateService rejects non-admin with 403",
			);
			await t.rejects(
				ServicesService.deleteService(s.service.id, s.barberUser),
				{ status: 403, code: "SERVICES_FORBIDDEN" },
				"deleteService rejects non-admin with 403",
			);
			t.same(await snapshot(s), before, "nada mudou no banco");
		}),
	);

	t.test("productsService blocks non-admin users (HTTP 403 PRODUCTS_FORBIDDEN)", (t) =>
		withFixtures(t, async (ctx, app) => {
			const s = await setup(ctx, app);
			const before = await snapshot(s);

			await t.rejects(
				ProductsService.createProduct({ name: "Pomada", price: 30 }, s.barberUser),
				{ status: 403, code: "PRODUCTS_FORBIDDEN" },
				"createProduct rejects non-admin with 403",
			);
			await t.rejects(
				ProductsService.updateProduct(s.product.id, { price: 35 }, s.barberUser),
				{ status: 403, code: "PRODUCTS_FORBIDDEN" },
				"updateProduct rejects non-admin with 403",
			);
			await t.rejects(
				ProductsService.deleteProduct(s.product.id, s.barberUser),
				{ status: 403, code: "PRODUCTS_FORBIDDEN" },
				"deleteProduct rejects non-admin with 403",
			);
			t.same(await snapshot(s), before, "nada mudou no banco");
		}),
	);

	t.test("expensesService blocks non-admin users (HTTP 403 EXPENSES_FORBIDDEN)", (t) =>
		withFixtures(t, async (ctx, app) => {
			const s = await setup(ctx, app);
			const before = await snapshot(s);

			await t.rejects(
				ExpensesService.createExpense({ description: "Energia", value: 150 }, s.barberUser),
				{ status: 403, code: "EXPENSES_FORBIDDEN" },
				"createExpense rejects non-admin with 403",
			);
			await t.rejects(
				ExpensesService.updateExpense(s.expense.id, { value: 160 }, s.barberUser),
				{ status: 403, code: "EXPENSES_FORBIDDEN" },
				"updateExpense rejects non-admin with 403",
			);
			await t.rejects(
				ExpensesService.deleteExpense(s.expense.id, s.barberUser),
				{ status: 403, code: "EXPENSES_FORBIDDEN" },
				"deleteExpense rejects non-admin with 403",
			);
			t.same(await snapshot(s), before, "nada mudou no banco (nenhuma despesa criada, alterada ou apagada)");
		}),
	);

	t.test("receivablesService blocks non-admin users (HTTP 403 RECEIVABLES_FORBIDDEN)", (t) =>
		withFixtures(t, async (ctx, app) => {
			const s = await setup(ctx, app);
			const pix = await paymentMethodId(s.shop.id);
			const before = await snapshot(s);

			await t.rejects(
				ReceivablesService.create({ description: "Cobrança", value: 50 }, s.barberUser),
				{ status: 403, code: "RECEIVABLES_FORBIDDEN" },
				"receivables create rejects non-admin with 403",
			);
			await t.rejects(
				ReceivablesService.update(s.receivable.id, { value: 60 }, s.barberUser),
				{ status: 403, code: "RECEIVABLES_FORBIDDEN" },
				"receivables update rejects non-admin with 403",
			);
			await t.rejects(
				ReceivablesService.receive(s.receivable.id, { payment_method_id: pix }, s.barberUser),
				{ status: 403, code: "RECEIVABLES_FORBIDDEN" },
				"receivables receive rejects non-admin with 403",
			);
			await t.rejects(
				ReceivablesService.cancel(s.receivable.id, s.barberUser),
				{ status: 403, code: "RECEIVABLES_FORBIDDEN" },
				"receivables cancel rejects non-admin with 403",
			);
			t.same(await snapshot(s), before, "cobrança segue aberta e com o mesmo valor");
		}),
	);

	// Agendamento pago real, criado pelo serviço real com serviço do catálogo e forma de pagamento Pix.
	async function paidAppointment(s) {
		return AppointmentsService.createAppointment(
			{
				client_name: "Cliente pago",
				day_key: "2026-06-15",
				time_slot: "10:00",
				status: "paid",
				payment_method_id: await paymentMethodId(s.shop.id),
				services: [{ id: s.service.id, quantity: 1 }],
			},
			s.adminUser,
		);
	}
	const appointmentRow = async (id) =>
		(await sql("SELECT status_pagamento, total::float AS total, forma_pagamento_id, valor_liquido::float AS liquido FROM agendamentos WHERE id = $1", [id]))[0];

	t.test("updateAppointment rejects altering net_value/payment_fee_value with HTTP 400 READONLY_FIELD", (t) =>
		withFixtures(t, async (ctx, app) => {
			const s = await setup(ctx, app);
			const appt = await paidAppointment(s);
			const before = await appointmentRow(appt.id);

			await t.rejects(
				AppointmentsService.updateAppointment(appt.id, { net_value: 100 }, s.adminUser),
				{ status: 400, code: "READONLY_FIELD" },
				"passing net_value throws 400 READONLY_FIELD",
			);
			await t.rejects(
				AppointmentsService.updateAppointment(appt.id, { payment_fee_value: 15 }, s.adminUser),
				{ status: 400, code: "READONLY_FIELD" },
				"passing payment_fee_value throws 400 READONLY_FIELD",
			);
			t.same(await appointmentRow(appt.id), before, "valores do agendamento intactos no banco");
		}),
	);

	t.test("updateAppointment rejects altering value, services, products, payment method or status on paid appointments with HTTP 400 APPOINTMENT_PAID_FINANCIAL_EDIT_FORBIDDEN", (t) =>
		withFixtures(t, async (ctx, app) => {
			const s = await setup(ctx, app);
			const appt = await paidAppointment(s);
			const before = await appointmentRow(appt.id);
			t.equal(before.status_pagamento, "pago");
			const dinheiro = await paymentMethodId(s.shop.id, "dinheiro");
			const expected = { status: 400, code: "APPOINTMENT_PAID_FINANCIAL_EDIT_FORBIDDEN" };

			await t.rejects(
				AppointmentsService.updateAppointment(appt.id, { status: "normal" }, s.adminUser),
				expected,
				"altering status on paid appointment throws 400 APPOINTMENT_PAID_FINANCIAL_EDIT_FORBIDDEN",
			);
			await t.rejects(
				AppointmentsService.updateAppointment(appt.id, { value: 200 }, s.adminUser),
				expected,
				"altering value on paid appointment throws 400 APPOINTMENT_PAID_FINANCIAL_EDIT_FORBIDDEN",
			);
			await t.rejects(
				AppointmentsService.updateAppointment(appt.id, { services: [{ id: s.service.id }] }, s.adminUser),
				expected,
				"altering services on paid appointment throws 400 APPOINTMENT_PAID_FINANCIAL_EDIT_FORBIDDEN",
			);
			await t.rejects(
				AppointmentsService.updateAppointment(appt.id, { payment_method_id: dinheiro }, s.adminUser),
				expected,
				"altering payment method on paid appointment throws 400 APPOINTMENT_PAID_FINANCIAL_EDIT_FORBIDDEN",
			);
			t.same(await appointmentRow(appt.id), before, "agendamento pago segue idêntico no banco");
			t.equal((await sql("SELECT count(*)::int AS n FROM agendamento_servicos WHERE agendamento_id = $1", [appt.id]))[0].n, 1, "serviço do agendamento intacto");
		}),
	);

	t.test("REAL HTTP ROUTE INTEGRATION: requireRole(['admin']) middleware enforces HTTP 403 for role 'barbeiro'", (t) =>
		withFixtures(t, async (ctx, app) => {
			const s = await setup(ctx, app);
			const headers = s.barber.headers;
			const pix = await paymentMethodId(s.shop.id);
			const before = await snapshot(s);
			const call = async (method, url, payload) => (await app.inject({ method, url, headers, payload })).statusCode;

			// 1. Services HTTP routes (POST, PUT, DELETE) -> HTTP 403
			t.equal(await call("POST", "/services", { name: "Corte", price: 50 }), 403, "POST /services returns 403 for barbeiro");
			t.equal(await call("PUT", `/services/${s.service.id}`, { price: 60 }), 403, "PUT /services/:id returns 403 for barbeiro");
			t.equal(await call("DELETE", `/services/${s.service.id}`), 403, "DELETE /services/:id returns 403 for barbeiro");

			// 2. Products HTTP routes (POST, PUT, DELETE) -> HTTP 403
			t.equal(await call("POST", "/products", { name: "Pomada", price: 30 }), 403, "POST /products returns 403 for barbeiro");
			t.equal(await call("PUT", `/products/${s.product.id}`, { price: 35 }), 403, "PUT /products/:id returns 403 for barbeiro");
			t.equal(await call("DELETE", `/products/${s.product.id}`), 403, "DELETE /products/:id returns 403 for barbeiro");

			// 3. Expenses HTTP routes (POST, PUT, DELETE) -> HTTP 403
			t.equal(await call("POST", "/expenses", { name: "Luz", value: 100, date: "2026-06-15" }), 403, "POST /expenses returns 403 for barbeiro");
			t.equal(await call("PUT", `/expenses/${s.expense.id}`, { value: 110 }), 403, "PUT /expenses/:id returns 403 for barbeiro");
			t.equal(await call("DELETE", `/expenses/${s.expense.id}`), 403, "DELETE /expenses/:id returns 403 for barbeiro");

			// 4. Receivables HTTP routes (POST, PUT, POST /receive, DELETE) -> HTTP 403
			t.equal(await call("POST", "/receivables", { value: 50 }), 403, "POST /receivables returns 403 for barbeiro");
			t.equal(await call("PUT", `/receivables/${s.receivable.id}`, { value: 60 }), 403, "PUT /receivables/:id returns 403 for barbeiro");
			t.equal(await call("POST", `/receivables/${s.receivable.id}/receive`, { payment_method_id: pix }), 403, "POST /receivables/:id/receive returns 403 for barbeiro");
			t.equal(await call("DELETE", `/receivables/${s.receivable.id}`), 403, "DELETE /receivables/:id returns 403 for barbeiro");

			t.same(await snapshot(s), before, "nenhuma rota negada alterou o banco");
		}),
	);
});
