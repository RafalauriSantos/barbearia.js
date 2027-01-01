const t = require("tap");
const fs = require("fs");
const path = require("path");
const { loadTestEnv, assertLocalOnly } = require("./support/local-guard");

loadTestEnv();
assertLocalOnly();

const fx = require("./support/fixtures");
const { sql, ownerWithShop, withFixtures } = require("./support/real-helpers");

t.setTimeout(120000);

// Das 15 tabelas com negocio_id, 12 têm rota que recebe o id do dado: ficam abaixo, via API.
// agendamento_servicos e agendamento_produtos só são alcançadas pelo agendamento (checadas no snapshot e na listagem);
// pagamentos não tem código que a use (checado por leitura dos fontes).
const TABLES = [
	"profissionais", "servicos", "produtos", "despesas", "clientes", "cliente_usos", "lista_espera", "formas_pagamento",
	"agendamentos", "agendamento_servicos", "agendamento_produtos", "contas_receber", "contas_pagar_fornecedores",
	"convites_profissionais", "pagamentos",
];

// Impressão digital das linhas do negócio: qualquer leitura que vire escrita muda o hash.
async function snapshot(negocioId) {
	const out = {};
	for (const table of TABLES) {
		const [row] = await sql(`SELECT count(*)::int AS n, md5(coalesce(string_agg(x::text, '|' ORDER BY x.id::text), '')) AS h FROM ${table} x WHERE x.negocio_id = $1`, [negocioId]);
		out[table] = `${row.n}:${row.h}`;
	}
	return out;
}

t.test("um negócio não lê, altera nem apaga dado do outro", (t) =>
	withFixtures(t, async (ctx, app) => {
		const a = await ownerWithShop(ctx, app, "Dono A");
		const b = await ownerWithShop(ctx, app, "Dono B");
		const bId = b.shop.id;

		const [prof] = await sql("INSERT INTO profissionais (negocio_id, nome) VALUES ($1, 'Prof B') RETURNING id", [bId]);
		const [servico] = await sql("INSERT INTO servicos (negocio_id, nome, preco) VALUES ($1, 'Servico B', 40) RETURNING id", [bId]);
		const [produto] = await sql("INSERT INTO produtos (negocio_id, nome, preco) VALUES ($1, 'Produto B', 25) RETURNING id", [bId]);
		const [despesa] = await sql("INSERT INTO despesas (negocio_id, descricao, valor, data) VALUES ($1, 'Despesa B', 100, '2026-06-01') RETURNING id", [bId]);
		const [cliente] = await sql("INSERT INTO clientes (negocio_id, nome) VALUES ($1, 'Cliente B') RETURNING id", [bId]);
		const [uso] = await sql("INSERT INTO cliente_usos (cliente_id, negocio_id, data, valor) VALUES ($1, $2, '2026-06-15', 45) RETURNING id", [cliente.id, bId]);
		const [espera] = await sql("INSERT INTO lista_espera (negocio_id, nome) VALUES ($1, 'Espera B') RETURNING id", [bId]);
		const [agenda] = await sql("INSERT INTO agendamentos (negocio_id, cliente_nome, data, hora, total) VALUES ($1, 'Agenda B', '2026-06-15', '10:00', 65) RETURNING id", [bId]);
		await sql("INSERT INTO agendamento_servicos (negocio_id, agendamento_id, servico_id, nome_servico, preco_unitario, subtotal) VALUES ($1, $2, $3, 'Servico B', 40, 40)", [bId, agenda.id, servico.id]);
		await sql("INSERT INTO agendamento_produtos (negocio_id, agendamento_id, produto_id, nome_produto, preco_unitario, subtotal) VALUES ($1, $2, $3, 'Produto B', 25, 25)", [bId, agenda.id, produto.id]);
		const [receber] = await sql("INSERT INTO contas_receber (negocio_id, nome_cliente, descricao, valor, data_divida) VALUES ($1, 'Devedor B', 'Divida B', 30, '2026-06-10') RETURNING id", [bId]);
		const [pagar] = await sql("INSERT INTO contas_pagar_fornecedores (negocio_id, origem_chave, fornecedor, descricao, valor, data_origem) VALUES ($1, $2, 'Fornecedor B', 'Compra B', 50, '2026-06-10') RETURNING id", [bId, `iso-${ctx.runId}`]);
		const [forma] = await sql("SELECT id FROM formas_pagamento WHERE negocio_id = $1 AND codigo = 'pix'", [bId]);
		await sql("INSERT INTO convites_profissionais (negocio_id, profissional_id, email, token_hash, expira_em) VALUES ($1, $2, $3, $4, now() + interval '1 day')", [bId, prof.id, `fx-${ctx.runId}-iso@fixtures.invalid`, `iso-hash-${ctx.runId}`]);
		await sql("INSERT INTO pagamentos (negocio_id, agendamento_id, valor, forma_pagamento_id) VALUES ($1, $2, 65, $3)", [bId, agenda.id, forma.id]).catch(() => {});

		const before = await snapshot(bId);
		for (const table of TABLES) t.match(before[table], /^[1-9]/, `negócio B tem linha em ${table}`);

		const h = a.headers;
		const as = (method, url, payload) => app.inject({ method, url, headers: h, ...(payload ? { payload } : {}) });
		const ids = async (url) => JSON.parse((await as("GET", url)).payload).map((r) => r.id);

		// Leitura: nada de B aparece nas listagens de A.
		const reads = [
			["/profissionais", prof.id], ["/services", servico.id], ["/products", produto.id], ["/expenses?start_date=2026-01-01&end_date=2026-12-31", despesa.id],
			["/clients/fixed", cliente.id], ["/clients/waitlist", espera.id], ["/payment-methods", forma.id],
			["/agendamentos?data=2026-06-15", agenda.id], ["/receivables", receber.id], ["/supplier-payables", pagar.id],
		];
		for (const [url, bRow] of reads) t.notOk((await ids(url)).includes(bRow), `GET ${url} não mostra dado do outro negócio`);
		const agendaList = (await as("GET", "/agendamentos?data=2026-06-15")).payload;
		t.notMatch(agendaList, /Servico B|Produto B/, "itens do agendamento de B não vazam");

		// Escrita e remoção por id de B: recusadas (403/404) e nada muda.
		const attacks = [
			["PATCH", `/profissionais/${prof.id}`, { nome: "Hack" }], ["POST", `/profissionais/${prof.id}/invite`, { email: `fx-${ctx.runId}-hack@fixtures.invalid` }],
			["DELETE", `/profissionais/${prof.id}`],
			["PUT", `/services/${servico.id}`, { name: "Hack" }], ["DELETE", `/services/${servico.id}`],
			["PUT", `/products/${produto.id}`, { name: "Hack" }], ["DELETE", `/products/${produto.id}`],
			["PUT", `/expenses/${despesa.id}`, { name: "Hack", value: 1, date: "2026-06-01" }], ["DELETE", `/expenses/${despesa.id}`],
			["PUT", `/clients/fixed/${cliente.id}`, { name: "Hack" }], ["DELETE", `/clients/fixed/${cliente.id}`],
			["POST", `/clients/fixed/${cliente.id}/usos`, { date: "2026-06-15", value: 1, paid: false }],
			["PUT", `/clients/fixed/${cliente.id}/usos/${uso.id}`, { value: 1 }], ["DELETE", `/clients/fixed/${cliente.id}/usos/${uso.id}`],
			["PUT", `/clients/waitlist/${espera.id}`, { name: "Hack" }], ["DELETE", `/clients/waitlist/${espera.id}`],
			["PATCH", `/payment-methods/${forma.id}`, { name: "Hack", active: false }],
			["PATCH", `/agendamentos/${agenda.id}`, { client_name: "Hack" }], ["DELETE", `/agendamentos/${agenda.id}`],
			["PUT", `/receivables/${receber.id}`, { client_name: "Hack", description: "Hack", value: 1, debt_date: "2026-06-10" }],
			["POST", `/receivables/${receber.id}/receive`, { payment_method_id: forma.id }], ["DELETE", `/receivables/${receber.id}`],
			["POST", `/supplier-payables/${pagar.id}/pay`, { payment_date: "2026-06-11" }],
		];
		for (const [method, url, payload] of attacks) {
			const res = await as(method, url, payload);
			t.ok([403, 404].includes(res.statusCode), `${method} ${url} recusado (HTTP ${res.statusCode})`);
		}
		t.same(await snapshot(bId), before, "nenhuma linha do negócio B mudou em nenhuma das 15 tabelas");

		// Linhas de itens sempre carregam o negocio_id do agendamento pai.
		t.same(await sql("SELECT count(*)::int AS n FROM agendamento_servicos s JOIN agendamentos a ON a.id = s.agendamento_id WHERE s.negocio_id <> a.negocio_id"), [{ n: 0 }]);
		t.same(await sql("SELECT count(*)::int AS n FROM agendamento_produtos s JOIN agendamentos a ON a.id = s.agendamento_id WHERE s.negocio_id <> a.negocio_id"), [{ n: 0 }]);
	}),
);

t.test("pagamentos não é lida nem escrita por nenhum código", (t) => {
	const roots = [path.join(__dirname, "..", "src"), path.join(__dirname, "..", "..", "src")];
	const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
	const users = roots.flatMap(walk).filter((f) => /\.(ts|js)$/.test(f) && /from\(\s*["'`]pagamentos["'`]/.test(fs.readFileSync(f, "utf8")));
	t.same(users, []);
	t.end();
});
