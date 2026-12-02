const t = require("tap");
const { loadTestEnv, assertLocalOnly } = require("./support/local-guard");

loadTestEnv();
assertLocalOnly();

const crypto = require("crypto");
const fx = require("./support/fixtures");
const { sql, ownerWithShop, barberWithLogin, paymentMethodId, withFixtures } = require("./support/real-helpers");
const AuthService = require("../src/services/authService");

t.setTimeout(120000);

t.test("Security Improvements Suite", async (t) => {
	t.test("Role middleware blocks non-admins", (t) =>
		withFixtures(t, async (ctx, app) => {
			const a = await ownerWithShop(ctx, app, "Dono Seguranca");
			const b = await barberWithLogin(ctx, app, a.shop, "Barbeiro Seguranca");
			const shopId = a.shop.id;
			const [service] = await sql("INSERT INTO servicos (barbearia_id, nome, preco) VALUES ($1, 'Corte', 50) RETURNING id", [shopId]);
			const [product] = await sql("INSERT INTO produtos (barbearia_id, nome, preco) VALUES ($1, 'Pomada', 30) RETURNING id", [shopId]);
			const [expense] = await sql("INSERT INTO despesas (barbearia_id, descricao, valor, data) VALUES ($1, 'Energia', 150, '2026-06-15') RETURNING id", [shopId]);
			const [receivable] = await sql(
				"INSERT INTO contas_receber (barbearia_id, nome_cliente, descricao, valor, data_divida) VALUES ($1, 'Cliente', 'Cobrança', 50, '2026-06-15') RETURNING id",
				[shopId],
			);
			const snapshot = async () => ({
				servicos: await sql("SELECT id, nome, preco::float AS preco FROM servicos WHERE barbearia_id = $1 ORDER BY id", [shopId]),
				produtos: await sql("SELECT id, nome, preco::float AS preco FROM produtos WHERE barbearia_id = $1 ORDER BY id", [shopId]),
				despesas: await sql("SELECT id, descricao, valor::float AS valor FROM despesas WHERE barbearia_id = $1 ORDER BY id", [shopId]),
				contas_receber: await sql("SELECT id, valor::float AS valor, status FROM contas_receber WHERE barbearia_id = $1 ORDER BY id", [shopId]),
			});
			const before = await snapshot();

			const routesToTest = [
				{ method: "POST", url: "/services" },
				{ method: "PUT", url: `/services/${service.id}` },
				{ method: "DELETE", url: `/services/${service.id}` },
				{ method: "POST", url: "/products" },
				{ method: "PUT", url: `/products/${product.id}` },
				{ method: "DELETE", url: `/products/${product.id}` },
				{ method: "POST", url: "/expenses" },
				{ method: "PUT", url: `/expenses/${expense.id}` },
				{ method: "DELETE", url: `/expenses/${expense.id}` },
				{ method: "POST", url: "/receivables" },
				{ method: "PUT", url: `/receivables/${receivable.id}` },
				{ method: "POST", url: `/receivables/${receivable.id}/receive` },
				{ method: "DELETE", url: `/receivables/${receivable.id}` },
			];

			for (const route of routesToTest) {
				const res = await app.inject({
					method: route.method,
					url: route.url,
					headers: b.headers,
					payload: route.method !== "DELETE" ? { name: "Test", price: 50 } : undefined,
				});
				t.equal(res.statusCode, 403, `Expected 403 for ${route.method} ${route.url}`);
				const body = JSON.parse(res.payload);
				t.equal(body.error, "Forbidden: insufficient permissions");
			}
			t.same(await snapshot(), before, "nenhuma rota negada alterou o banco");
		}),
	);

	t.test("Token version verification blocks invalid sessions", (t) =>
		withFixtures(t, async (ctx, app) => {
			const a = await ownerWithShop(ctx, app, "Dono Sessao");
			t.equal((await app.inject({ method: "GET", url: "/services", headers: a.headers })).statusCode, 200, "token de versão 1 vale enquanto o usuário está na versão 1");

			// Sessão invalidada no banco (usuário passa à versão 2); o token emitido segue com versão 1.
			await sql("UPDATE usuarios SET token_version = 2 WHERE id = $1", [a.owner.id]);

			const res = await app.inject({ method: "GET", url: "/services", headers: a.headers });

			t.equal(res.statusCode, 401);
		}),
	);

	t.test("OTP code limit blocks code after 5 failed attempts", (t) =>
		withFixtures(t, async (ctx) => {
			const user = await fx.createUser(ctx, { verified: false });
			const [code] = await sql(
				"INSERT INTO email_verification_codes (user_id, code_hash, expira_em) VALUES ($1, $2, now() + interval '15 minutes') RETURNING id",
				[user.id, crypto.randomBytes(16).toString("hex")],
			);
			const state = async () => (await sql("SELECT attempts_count AS n, usado_em FROM email_verification_codes WHERE id = $1", [code.id]))[0];

			// Attempt 1 to 4
			for (let i = 0; i < 4; i++) {
				await t.rejects(AuthService.verifyEmailCode({ email: user.email, code: "000000" }), { code: "INVALID_VERIFICATION_CODE" });
			}

			const afterFour = await state();
			t.equal(afterFour.n, 4);
			t.equal(afterFour.usado_em, null, "código ainda ativo após 4 tentativas");

			// 5th attempt: should mark used
			await t.rejects(AuthService.verifyEmailCode({ email: user.email, code: "000000" }), { code: "INVALID_VERIFICATION_CODE" });

			const afterFive = await state();
			t.equal(afterFive.n, 5);
			t.ok(afterFive.usado_em, "código marcado como usado na 5ª tentativa");
			t.equal((await sql("SELECT email_verificado_em FROM usuarios WHERE id = $1", [user.id]))[0].email_verificado_em, null, "e-mail segue não verificado");
		}),
	);

	t.test("Paid appointment financial edit blocked (HTTP 400 APPOINTMENT_PAID_FINANCIAL_EDIT_FORBIDDEN)", (t) =>
		withFixtures(t, async (ctx, app) => {
			const a = await ownerWithShop(ctx, app, "Dono Pago");
			const pix = await paymentMethodId(a.shop.id);
			const created = await app.inject({
				method: "POST",
				url: "/agendamentos",
				headers: a.headers,
				payload: { client_name: "Cliente pago", day_key: "2026-06-15", time_slot: "10:00", value: 50, status: "paid", payment_method_id: pix },
			});
			t.equal(created.statusCode, 201, "agendamento pago criado pela rota real");
			const id = JSON.parse(created.payload).id;
			const row = async () => (await sql("SELECT status_pagamento, total::float AS total, forma_pagamento_id, valor_liquido::float AS liquido FROM agendamentos WHERE id = $1", [id]))[0];
			const before = await row();

			const res = await app.inject({
				method: "PUT",
				url: `/agendamentos/${id}`,
				headers: a.headers,
				payload: { value: 100, status: "paid" },
			});

			t.equal(res.statusCode, 400, "Should block updating value of paid appointment");
			t.equal(JSON.parse(res.payload).code, "APPOINTMENT_PAID_FINANCIAL_EDIT_FORBIDDEN");
			t.same(await row(), before, "valor do agendamento pago intacto no banco");
		}),
	);
});
