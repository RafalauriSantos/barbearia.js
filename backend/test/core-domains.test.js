const t = require("tap");
const crypto = require("crypto");
const path = require("path");
const { execFileSync } = require("child_process");
const { loadTestEnv, assertLocalOnly } = require("./support/local-guard");

loadTestEnv();
assertLocalOnly();

// O env da aplicação é lido na carga do módulo: o tenant padrão e a chave de debug (usados só por /reset) são definidos antes de qualquer require da app.
const DEBUG_KEY = crypto.randomBytes(12).toString("hex");
const DEFAULT_SHOP = crypto.randomUUID();
process.env.ADMIN_DEBUG_KEY = DEBUG_KEY;
process.env.DEFAULT_NEGOCIO_ID = DEFAULT_SHOP;

const fx = require("./support/fixtures");
const { sql, ownerWithShop, profissionalWithLogin, withFixtures } = require("./support/real-helpers");

t.setTimeout(120000);

const json = (res) => JSON.parse(res.payload);

t.test("core CRUD routes respond through layered modules", (t) =>
	withFixtures(t, async (ctx, app) => {
		const a = await ownerWithShop(ctx, app, "Dono Domínios");
		const renan = await profissionalWithLogin(ctx, app, a.shop, "Renan");
		await sql("INSERT INTO produtos (negocio_id, nome, preco) VALUES ($1, 'Pomada', 35)", [a.shop.id]);
		await sql(
			"INSERT INTO despesas (negocio_id, descricao, valor, data) VALUES ($1, 'Aluguel', 100, '2026-04-29'), ($1, 'Energia', 80, '2026-04-01'), ($1, 'Fora do período', 50, '2026-05-15')",
			[a.shop.id],
		);
		await sql("INSERT INTO lista_espera (negocio_id, nome) VALUES ($1, 'Aguardando')", [a.shop.id]);

		const products = await app.inject({ method: "GET", url: "/products", headers: a.headers });
		t.equal(products.statusCode, 200);
		t.equal(json(products)[0].name, "Pomada");

		const expenses = await app.inject({ method: "GET", url: "/expenses?date=2026-04-29", headers: a.headers });
		t.equal(expenses.statusCode, 200);
		t.equal(json(expenses)[0].date, "2026-04-29");
		t.same(json(expenses).map((e) => e.name), ["Aluguel"], "filtro por dia traz só as despesas do dia");

		const expensesPeriod = await app.inject({ method: "GET", url: "/expenses?start_date=2026-04-01&end_date=2026-04-30", headers: a.headers });
		t.equal(expensesPeriod.statusCode, 200);
		t.same(json(expensesPeriod).map((e) => e.name).sort(), ["Aluguel", "Energia"], "filtro por período exclui o que está fora");
		t.ok(json(expensesPeriod).some((e) => e.date === "2026-04-01"));

		const createdFixedClient = await app.inject({
			method: "POST",
			url: "/clients/fixed",
			headers: a.headers,
			payload: { name: "Mensalista", phone: "(11) 99999-0000", interval_days: 15, package_total_cuts: 4 },
		});
		t.equal(createdFixedClient.statusCode, 201);
		t.equal(json(createdFixedClient).name, "Mensalista");
		const clientId = json(createdFixedClient).id;
		t.same(
			await sql("SELECT nome, intervalo_dias, pacote_total_usos FROM clientes WHERE id = $1", [clientId]),
			[{ nome: "Mensalista", intervalo_dias: 15, pacote_total_usos: 4 }],
			"cliente fixo gravado no banco",
		);

		const fixedClients = await app.inject({ method: "GET", url: "/clients/fixed", headers: a.headers });
		t.equal(fixedClients.statusCode, 200);
		t.equal(json(fixedClients)[0].name, "Mensalista");

		const createdCut = await app.inject({
			method: "POST",
			url: `/clients/fixed/${clientId}/usos`,
			headers: a.headers,
			payload: { date: "2026-04-29", value: 45, paid: false },
		});
		t.equal(createdCut.statusCode, 201);
		t.equal(json(createdCut).id, clientId);
		t.same(
			await sql("SELECT data::text AS data, valor::float AS valor, pago FROM cliente_usos WHERE cliente_id = $1", [clientId]),
			[{ data: "2026-04-29", valor: 45, pago: false }],
			"corte gravado no banco",
		);

		const waitlist = await app.inject({ method: "GET", url: "/clients/waitlist", headers: a.headers });
		t.equal(waitlist.statusCode, 200);
		t.equal(json(waitlist)[0].name, "Aguardando");

		const appointment = await app.inject({
			method: "POST",
			url: "/agendamentos",
			headers: a.headers,
			payload: { client_name: "Cliente", day_key: "2026-04-29", time_slot: "11:00", value: 40, profissional_id: renan.profissional.id },
		});
		t.equal(appointment.statusCode, 201);
		t.equal(json(appointment).client_name, "Cliente");
		t.same(
			await sql("SELECT profissional_id, data::text AS data, hora::text AS hora, total::float AS total, status_pagamento FROM agendamentos WHERE id = $1", [json(appointment).id]),
			[{ profissional_id: renan.profissional.id, data: "2026-04-29", hora: "11:00:00", total: 40, status_pagamento: "pendente" }],
			"agendamento gravado no banco para o profissional informado",
		);

		const profissionais = await app.inject({ method: "GET", url: "/profissionais", headers: a.headers });
		t.equal(profissionais.statusCode, 200);
		t.ok(json(profissionais).some((b) => b.name === "Renan"));

		const profile = await app.inject({ method: "GET", url: "/profile", headers: a.headers });
		t.equal(profile.statusCode, 200);
		t.equal(json(profile).nomeNegocio, "Dono Domínios");

		const updatedProfile = await app.inject({
			method: "PUT",
			url: "/profile",
			headers: a.headers,
			payload: {
				nomeNegocio: "Gestor Negocio Prime",
				nomeProfissional: "Rafael",
				phone: "(11) 99999-9999",
				address: "Rua Central, 100",
				openingTime: "08:00",
				closingTime: "19:00",
				appointmentDuration: 45,
				scheduleInterval: 15,
			},
		});
		t.equal(updatedProfile.statusCode, 200);
		t.equal(json(updatedProfile).appointmentDuration, 45);
		t.same(
			await sql("SELECT nome, duracao_atendimento_min, intervalo_agenda_min, horario_fechamento::text AS fechamento FROM negocios WHERE id = $1", [a.shop.id]),
			[{ nome: "Gestor Negocio Prime", duracao_atendimento_min: 45, intervalo_agenda_min: 15, fechamento: "19:00:00" }],
			"perfil gravado no banco",
		);
	}),
);

t.test("debug routes reset only the default shop and validate the test email request", (t) =>
	withFixtures(t, async (ctx, app) => {
		// Negocio padrão (a que o /reset limpa) e um negocio vizinho que não pode ser tocada.
		const defaultOwner = await fx.createUser(ctx, { nome: "Dono Padrão" });
		await sql("INSERT INTO negocios (id, nome, usuario_dono_id) VALUES ($1, 'Padrão', $2)", [DEFAULT_SHOP, defaultOwner.id]);
		ctx.shops.push(DEFAULT_SHOP);
		const other = await ownerWithShop(ctx, app, "Dono Vizinho");

		const seed = async (shopId) => {
			const [service] = await sql("INSERT INTO servicos (negocio_id, nome, preco) VALUES ($1, 'Corte', 40) RETURNING id", [shopId]);
			const [product] = await sql("INSERT INTO produtos (negocio_id, nome, preco) VALUES ($1, 'Gel', 25) RETURNING id", [shopId]);
			const [appt] = await sql(
				"INSERT INTO agendamentos (negocio_id, cliente_nome, data, hora, total) VALUES ($1, 'Cliente', '2026-06-15', '10:00', 65) RETURNING id",
				[shopId],
			);
			await sql("INSERT INTO agendamento_servicos (negocio_id, agendamento_id, servico_id, nome_servico, preco_unitario, subtotal) VALUES ($3, $1, $2, 'Corte', 40, 40)", [appt.id, service.id, shopId]);
			await sql("INSERT INTO agendamento_produtos (negocio_id, agendamento_id, produto_id, nome_produto, preco_unitario, subtotal) VALUES ($3, $1, $2, 'Gel', 25, 25)", [appt.id, product.id, shopId]);
			await sql("INSERT INTO despesas (negocio_id, descricao, valor, data) VALUES ($1, 'Aluguel', 100, '2026-06-01')", [shopId]);
			const [client] = await sql("INSERT INTO clientes (negocio_id, nome) VALUES ($1, 'Fixo') RETURNING id", [shopId]);
			await sql("INSERT INTO cliente_usos (cliente_id, negocio_id, data, valor) VALUES ($1, $2, '2026-06-15', 45)", [client.id, shopId]);
			await sql("INSERT INTO lista_espera (negocio_id, nome) VALUES ($1, 'Aguardando')", [shopId]);
			await sql("INSERT INTO contas_receber (negocio_id, nome_cliente, descricao, valor, data_divida) VALUES ($1, 'Devedor', 'Dívida', 30, '2026-06-10')", [shopId]);
		};
		const state = async (shopId) =>
			(
				await sql(
					`SELECT
					   (SELECT count(*)::int FROM agendamentos WHERE negocio_id = $1) AS agendamentos,
					   (SELECT count(*)::int FROM agendamento_servicos s JOIN agendamentos a ON a.id = s.agendamento_id WHERE a.negocio_id = $1) AS itens_servico,
					   (SELECT count(*)::int FROM agendamento_produtos p JOIN agendamentos a ON a.id = p.agendamento_id WHERE a.negocio_id = $1) AS itens_produto,
					   (SELECT count(*)::int FROM despesas WHERE negocio_id = $1) AS despesas,
					   (SELECT count(*)::int FROM clientes WHERE negocio_id = $1 AND ativo) AS clientes_ativos,
					   (SELECT count(*)::int FROM cliente_usos WHERE negocio_id = $1) AS cortes,
					   (SELECT count(*)::int FROM lista_espera WHERE negocio_id = $1) AS espera,
					   (SELECT count(*)::int FROM contas_receber WHERE negocio_id = $1) AS receber,
					   (SELECT count(*)::int FROM produtos WHERE negocio_id = $1 AND ativo) AS produtos_ativos,
					   (SELECT count(*)::int FROM servicos WHERE negocio_id = $1 AND ativo) AS servicos_ativos`,
					[shopId],
				)
			)[0];
		await seed(DEFAULT_SHOP);
		await seed(other.shop.id);
		const untouched = await state(other.shop.id);
		t.equal((await state(DEFAULT_SHOP)).agendamentos, 1, "dados do tenant padrão criados");

		const unauthorized = await app.inject({ method: "DELETE", url: "/reset", headers: { "x-admin-debug-key": "chave-errada" } });
		t.equal(unauthorized.statusCode, 401, "sem a chave de debug o reset é recusado");
		t.equal((await state(DEFAULT_SHOP)).agendamentos, 1, "reset recusado não apagou nada");

		const reset = await app.inject({ method: "DELETE", url: "/reset", headers: { "x-admin-debug-key": DEBUG_KEY } });
		t.equal(reset.statusCode, 204);
		t.same(
			await state(DEFAULT_SHOP),
			{ agendamentos: 0, itens_servico: 0, itens_produto: 0, despesas: 0, clientes_ativos: 0, cortes: 0, espera: 0, receber: 0, produtos_ativos: 0, servicos_ativos: 0 },
			"reset apagou os dados do tenant padrão e desativou clientes, produtos e serviços",
		);
		t.same(await state(other.shop.id), untouched, "o negocio vizinho não foi tocado");

		const missingRecipient = await app.inject({ method: "POST", url: "/test-email", headers: { "x-admin-debug-key": DEBUG_KEY }, payload: {} });
		t.equal(missingRecipient.statusCode, 400);
		t.equal(json(missingRecipient).code, "EMAIL_TO_REQUIRED");

		// Sem provedor de e-mail configurado na suíte local (Brevo/SMTP são zerados), a rota real responde pelo caminho local.
		// Limite: o conteúdo entregue (to/subject/text) não é observável sem um capturador SMTP (ver relatório).
		const testEmail = await app.inject({
			method: "POST",
			url: "/test-email",
			headers: { "x-admin-debug-key": DEBUG_KEY },
			payload: { to: "rafael@example.com", subject: "Teste Brevo", text: "Mensagem de teste" },
		});
		t.equal(testEmail.statusCode, 200);
		t.equal(json(testEmail).ok, true);
	}),
);

t.test("system routes are not available in production", async (t) => {
	// NODE_ENV é lido na carga do módulo: a aplicação real sobe em processo filho em modo production.
	const script = `require("./src/app").buildApp().then(async (app) => {
		const reset = await app.inject({ method: "DELETE", url: "/reset" });
		const email = await app.inject({ method: "POST", url: "/test-email" });
		console.log(JSON.stringify({ reset: reset.statusCode, email: email.statusCode }));
		await app.close();
	})`;
	const out = execFileSync(process.execPath, ["-r", "tsx/cjs", "-e", script], {
		cwd: path.join(__dirname, ".."),
		env: { ...process.env, NODE_ENV: "production", JWT_SECRET: "production-test-secret-with-at-least-32-chars" },
		encoding: "utf8",
	});
	const result = out.split("\n").find((line) => line.startsWith('{"reset"'));
	t.same(JSON.parse(result), { reset: 404, email: 404 });
});
