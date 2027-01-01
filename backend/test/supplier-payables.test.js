const t = require("tap");
const { loadTestEnv, assertLocalOnly } = require("./support/local-guard");

loadTestEnv();
assertLocalOnly();

const fx = require("./support/fixtures");
const { sql, ownerWithShop, withFixtures } = require("./support/real-helpers");

t.setTimeout(120000);

async function insertPayable(ctx, shopId) {
	const [row] = await sql(
		`INSERT INTO contas_pagar_fornecedores (negocio_id, origem_chave, fornecedor, descricao, valor, data_origem)
		 VALUES ($1, $2, 'Fornecedor Fixture', 'Pomada', 25.50, '2026-06-01') RETURNING id`,
		[shopId, `fx-${ctx.runId}-payable-${++ctx.counter}`],
	);
	return row.id;
}

t.test("supplier payable payment is idempotent", (t) =>
	withFixtures(t, async (ctx, app) => {
		const a = await ownerWithShop(ctx, app, "Dono A");
		const id = await insertPayable(ctx, a.shop.id);
		const pay = () => app.inject({ method: "POST", url: `/supplier-payables/${id}/pay`, headers: a.headers, payload: { payment_date: "2026-06-20" } });

		const first = await pay();
		const second = await pay();

		t.equal(first.statusCode, 200);
		t.equal(second.statusCode, 200);
		t.equal(JSON.parse(first.payload).status, "pago");
		t.equal(JSON.parse(second.payload).status, "pago");
		const expenses = await sql("SELECT id FROM despesas WHERE conta_fornecedor_id = $1", [id]);
		t.equal(expenses.length, 1, "a baixa gerou uma única despesa");
		const [row] = await sql("SELECT status, despesa_id FROM contas_pagar_fornecedores WHERE id = $1", [id]);
		t.equal(row.status, "pago");
		t.equal(row.despesa_id, expenses[0].id);
	}),
);

t.test("profissional cannot manage supplier payables", (t) =>
	withFixtures(t, async (ctx, app) => {
		const a = await ownerWithShop(ctx, app, "Dono A");
		const profissionalUser = await fx.createUser(ctx, { nome: "Profissional" });
		await fx.createProfissional(ctx, { shopId: a.shop.id, userId: profissionalUser.id });
		const profissionalHeaders = await fx.loginAs(app, profissionalUser);

		const res = await app.inject({ method: "GET", url: "/supplier-payables", headers: profissionalHeaders });
		t.equal(res.statusCode, 403);

		// Mesma regra no serviço real, com o usuário real carregado do banco.
		const AuthService = require("../src/services/authService");
		const service = require("../src/services/supplierPayablesService");
		const user = await AuthService.getCurrentUser(profissionalUser.id);
		t.equal(user.role, "profissional");
		await t.rejects(service.list({}, user), { status: 403, code: "SUPPLIER_PAYABLES_FORBIDDEN" });
	}),
);
