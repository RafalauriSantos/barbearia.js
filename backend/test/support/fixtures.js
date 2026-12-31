// Fixtures reais: criam dados no Supabase local por SQL e entram na aplicação real por login de verdade.
// Nada aqui usa mock ou token fabricado. Toda conexão passa pela trava de banco local.
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const { Client } = require("pg");
const { assertLocalOnly } = require("./local-guard");

const TEST_PASSWORD = "Fixture#12345";
const AUDIT_TRIGGER = "trg_prevent_audit_log_tampering";

async function connect() {
	assertLocalOnly();
	const client = new Client({ connectionString: process.env.DATABASE_URL, ssl: false });
	await client.connect();
	return client;
}

// Tudo o que uma execução cria fica registrado aqui para o cleanup remover só o que é dela.
function createFixtureContext() {
	return { runId: crypto.randomBytes(4).toString("hex"), counter: 0, users: [], shops: [], profissionais: [] };
}

function emailPattern(ctx) {
	return `fx-${ctx.runId}-%@fixtures.invalid`;
}

async function createUser(ctx, { verified = true, password = TEST_PASSWORD, nome = "Fixture User" } = {}) {
	const email = `fx-${ctx.runId}-${++ctx.counter}@fixtures.invalid`;
	const hash = await bcrypt.hash(password, 4);
	const client = await connect();
	try {
		const { rows } = await client.query(
			`INSERT INTO usuarios (nome, email, senha_hash, email_verificado_em, token_version)
			 VALUES ($1, $2, $3, CASE WHEN $4::boolean THEN now() END, 1) RETURNING id`,
			[nome, email, hash, verified],
		);
		ctx.users.push(rows[0].id);
		return { id: rows[0].id, email, password };
	} finally {
		await client.end();
	}
}

async function createShop(ctx, { ownerId, nome = "Negocio Fixture" }) {
	const client = await connect();
	try {
		const { rows } = await client.query("INSERT INTO negocios (nome, usuario_dono_id) VALUES ($1, $2) RETURNING id", [nome, ownerId]);
		ctx.shops.push(rows[0].id);
		return { id: rows[0].id, ownerId };
	} finally {
		await client.end();
	}
}

async function createProfissional(ctx, { shopId, userId, nome = "Profissional Fixture", cargo = "profissional", ativo = true }) {
	const client = await connect();
	try {
		const { rows } = await client.query(
			"INSERT INTO profissionais (negocio_id, usuario_id, nome, cargo, ativo) VALUES ($1, $2, $3, $4, $5) RETURNING id",
			[shopId, userId, nome, cargo, ativo],
		);
		ctx.profissionais.push(rows[0].id);
		return { id: rows[0].id, shopId, userId };
	} finally {
		await client.end();
	}
}

// Instância nova da aplicação real, sem mexer em cache de módulos.
async function buildTestApp() {
	return require("../../src/app").buildApp();
}

// Login real: o token vem do próprio POST /auth/login.
async function loginAs(app, user) {
	const res = await app.inject({
		method: "POST",
		url: "/auth/login",
		payload: { email: user.email, password: user.password, turnstileToken: "dummy-turnstile-token" },
	});
	if (res.statusCode !== 200) throw new Error(`loginAs falhou para ${user.email}: HTTP ${res.statusCode}`);
	return { authorization: `Bearer ${JSON.parse(res.payload).accessToken}` };
}

// Linhas por tabela de public (exceto knex_*), para provar que a execução não deixa resíduo.
async function countAllTables() {
	const client = await connect();
	try {
		const { rows } = await client.query(
			"SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name NOT LIKE 'knex\\_%' ORDER BY 1",
		);
		const counts = {};
		for (const { t } of rows) counts[t] = (await client.query(`SELECT count(*)::int AS n FROM public."${t}"`)).rows[0].n;
		return counts;
	} finally {
		await client.end();
	}
}

// Remove tudo o que a execução criou, na ordem das chaves RESTRICT. audit_logs é imutável por trigger:
// o trigger é desligado só dentro da transação (DDL transacional; erro faz ROLLBACK e o trigger continua ligado).
async function cleanup(ctx) {
	const client = await connect();
	const users = ctx.users;
	const like = emailPattern(ctx);
	try {
		await client.query("BEGIN");
		const { rows } = await client.query("SELECT id FROM negocios WHERE usuario_dono_id = ANY($1) OR id = ANY($2)", [users, ctx.shops]);
		const shops = rows.map((r) => r.id);

		await client.query(`ALTER TABLE public.audit_logs DISABLE TRIGGER ${AUDIT_TRIGGER}`);
		await client.query("DELETE FROM audit_logs WHERE user_id = ANY($1) OR negocio_id = ANY($2) OR metadata->>'email' LIKE $3", [users, shops, like]);
		await client.query(`ALTER TABLE public.audit_logs ENABLE TRIGGER ${AUDIT_TRIGGER}`);

		for (const table of [
			"agendamento_servicos", "agendamento_produtos", "contas_receber", "contas_pagar_fornecedores", "pagamentos",
			"cliente_usos", "lista_espera", "agendamentos", "despesas", "clientes", "convites_profissionais", "servicos",
			"produtos", "formas_pagamento", "profissionais",
		]) {
			await client.query(`DELETE FROM ${table} WHERE negocio_id = ANY($1)`, [shops]);
		}
		await client.query("DELETE FROM negocios WHERE id = ANY($1)", [shops]);
		await client.query("DELETE FROM email_verification_codes WHERE user_id = ANY($1)", [users]);
		await client.query("DELETE FROM password_reset_codes WHERE user_id = ANY($1)", [users]);
		await client.query("DELETE FROM login_attempts WHERE email LIKE $1", [like]);
		await client.query("DELETE FROM usuarios WHERE id = ANY($1) OR email LIKE $2", [users, like]);
		await client.query("COMMIT");
	} catch (err) {
		await client.query("ROLLBACK").catch(() => {});
		throw err;
	} finally {
		await client.end();
	}
}

// Depois do cleanup nada da execução pode sobrar em nenhuma tabela envolvida.
async function assertNoResidue(ctx) {
	const client = await connect();
	const like = emailPattern(ctx);
	try {
		const checks = [
			["usuarios", "SELECT count(*)::int AS n FROM usuarios WHERE id = ANY($1) OR email LIKE $2", [ctx.users, like]],
			["negocios", "SELECT count(*)::int AS n FROM negocios WHERE usuario_dono_id = ANY($1) OR id = ANY($2)", [ctx.users, ctx.shops]],
			["profissionais", "SELECT count(*)::int AS n FROM profissionais WHERE usuario_id = ANY($1) OR id = ANY($2)", [ctx.users, ctx.profissionais]],
			["audit_logs", "SELECT count(*)::int AS n FROM audit_logs WHERE user_id = ANY($1) OR negocio_id = ANY($2) OR metadata->>'email' LIKE $3", [ctx.users, ctx.shops, like]],
			["login_attempts", "SELECT count(*)::int AS n FROM login_attempts WHERE email LIKE $1", [like]],
		];
		const leftovers = [];
		for (const [table, sql, params] of checks) {
			const { rows } = await client.query(sql, params);
			if (rows[0].n > 0) leftovers.push(`${table}=${rows[0].n}`);
		}
		if (leftovers.length > 0) throw new Error(`Resíduo de fixtures: ${leftovers.join(", ")}`);
	} finally {
		await client.end();
	}
}

module.exports = { createFixtureContext, createUser, createShop, createProfissional, buildTestApp, loginAs, countAllTables, cleanup, assertNoResidue, TEST_PASSWORD };
