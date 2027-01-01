// Dados reais no Supabase local: usuário, barbearia e barbeiros pelas fixtures do back end;
// serviços, produtos e atendimentos pela própria API local (login real).
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const backendSupport = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "backend", "test", "support");
const { assertLocalOnly, loadTestEnv } = require(path.join(backendSupport, "local-guard"));
const fixtures = require(path.join(backendSupport, "fixtures"));
const { Client } = createRequire(path.join(backendSupport, "fixtures.js"))("pg");

export const API_URL = process.env.VITE_API_URL || "http://127.0.0.1:3000";

export function dayKey(offset = 0) {
	const date = new Date();
	date.setDate(date.getDate() + offset);
	const pad = (n) => String(n).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export async function sql(text, params = []) {
	loadTestEnv();
	assertLocalOnly();
	const client = new Client({ connectionString: process.env.DATABASE_URL, ssl: false });
	await client.connect();
	try {
		return (await client.query(text, params)).rows;
	} finally {
		await client.end();
	}
}

export async function loginApi(user) {
	const response = await fetch(`${API_URL}/auth/login`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ email: user.email, password: user.password, turnstileToken: "dummy-turnstile-token" }),
	});
	if (!response.ok) throw new Error(`login da API local falhou (HTTP ${response.status})`);
	return response.json();
}

function apiFor(session) {
	return async (method, route, body) => {
		const response = await fetch(`${API_URL}${route}`, {
			method,
			headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), Authorization: `Bearer ${session.accessToken}` },
			body: body === undefined ? undefined : JSON.stringify(body),
		});
		const text = await response.text();
		if (!response.ok) throw new Error(`${method} ${route} falhou (HTTP ${response.status}): ${text}`);
		return text ? JSON.parse(text) : null;
	};
}

// Cria um mundo isolado por teste. `others` são barbeiros sem login; `staff` é um barbeiro com login (não admin).
export async function createWorld({ others = ["Ana Silva", "Bruno Costa"], withStaff = false } = {}) {
	loadTestEnv();
	assertLocalOnly();
	const ctx = fixtures.createFixtureContext();
	const ownerName = `Dono ${ctx.runId}`;
	const owner = await fixtures.createUser(ctx, { nome: ownerName });
	const shop = await fixtures.createShop(ctx, { ownerId: owner.id, nome: `Barbearia ${ctx.runId}` });
	// O barbeiro do dono nasce antes do primeiro login, para a API não criar outro.
	const ownerProfissional = await fixtures.createProfissional(ctx, { shopId: shop.id, userId: owner.id, nome: ownerName, cargo: "dono" });
	const profissionais = [];
	for (const nome of others) {
		profissionais.push({ nome, ...(await fixtures.createProfissional(ctx, { shopId: shop.id, nome })) });
	}
	let staff = null;
	if (withStaff) {
		const user = await fixtures.createUser(ctx, { nome: `Equipe ${ctx.runId}` });
		const profissional = await fixtures.createProfissional(ctx, { shopId: shop.id, userId: user.id, nome: `Equipe ${ctx.runId}` });
		staff = { user, profissional };
	}

	const session = await loginApi(owner);
	const api = apiFor(session);
	await sql("UPDATE formas_pagamento SET ativo = false WHERE negocio_id = $1 AND codigo = 'outro'", [shop.id]);
	await sql("UPDATE formas_pagamento SET taxa_percentual = 3.5 WHERE negocio_id = $1 AND codigo = 'cartao_credito'", [shop.id]);
	const methods = Object.fromEntries((await api("GET", "/payment-methods")).map((m) => [m.code, m]));

	return {
		ctx,
		owner,
		shop,
		ownerProfissional,
		profissionais,
		staff,
		methods,
		session,
		api,
		sql,
		async addService(name, price) {
			return api("POST", "/services", { name, price });
		},
		async addProduct(name, price) {
			return api("POST", "/products", { name, price, stock_quantity: 50 });
		},
		async addAppointment(data) {
			return api("POST", "/agendamentos", data);
		},
		async cleanup() {
			await fixtures.cleanup(ctx);
			await fixtures.assertNoResidue(ctx);
		},
	};
}

// Usuário verificado sem barbearia e sem vínculo com barbeiro (a API o trata como admin sem agenda).
export async function createLonelyUser() {
	loadTestEnv();
	assertLocalOnly();
	const ctx = fixtures.createFixtureContext();
	const user = await fixtures.createUser(ctx, { nome: `Sem agenda ${ctx.runId}` });
	const session = await loginApi(user);
	return {
		ctx,
		user,
		session,
		async cleanup() {
			await fixtures.cleanup(ctx);
			await fixtures.assertNoResidue(ctx);
		},
	};
}

// Usuário real ainda sem e-mail confirmado (não entra no app até confirmar o código).
export async function createUnverifiedUser() {
	loadTestEnv();
	assertLocalOnly();
	const ctx = fixtures.createFixtureContext();
	const user = await fixtures.createUser(ctx, { verified: false });
	return {
		ctx,
		user,
		async cleanup() {
			await fixtures.cleanup(ctx);
			await fixtures.assertNoResidue(ctx);
		},
	};
}

// Cadastro feito pela própria tela: o usuário só passa a existir depois. Apaga o que o cadastro criou
// (usuário, barbearia, códigos e as linhas de limite de cadastro por IP) e confere que nada sobrou.
export async function createSignup() {
	loadTestEnv();
	assertLocalOnly();
	const ctx = fixtures.createFixtureContext();
	const email = `fx-${ctx.runId}-1@fixtures.invalid`;
	const [{ startedAt, logs }] = await sql("SELECT now() AS \"startedAt\", (SELECT count(*)::int FROM registration_logs) AS logs");
	return {
		ctx,
		email,
		password: "SenhaTeste123",
		async cleanup() {
			ctx.users.push(...(await sql("SELECT id FROM usuarios WHERE email = $1", [email])).map((r) => r.id));
			await sql("DELETE FROM registration_logs WHERE criado_em >= $1", [startedAt]);
			await fixtures.cleanup(ctx);
			await fixtures.assertNoResidue(ctx);
			const [after] = await sql("SELECT count(*)::int AS n FROM registration_logs");
			if (after.n !== logs) throw new Error(`Resíduo em registration_logs: ${after.n} (antes: ${logs})`);
		},
	};
}
