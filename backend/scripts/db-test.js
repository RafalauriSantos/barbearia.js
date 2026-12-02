// Comandos de banco para a suíte de testes. Sempre atrás da trava de banco local.
// Uso: node scripts/db-test.js <check|migrate|reset|snapshot>
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { assertLocalOnly, loadTestEnv } = require("../test/support/local-guard");

const SNAPSHOT_FILE = path.join(__dirname, "..", "test", "support", "schema-after-chain.snapshot.json");
const MIGRATIONS_DIR = path.join(__dirname, "..", "db", "migrations");
const EXIT_OUT_OF_SYNC = 3;

class OutOfSyncError extends Error {}

function migrationFiles() {
	return fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".js"));
}

// Confere se o banco tem todas as migrações registradas e todas as tabelas e funções do snapshot.
async function assertSchemaReady(connectionString = process.env.DATABASE_URL) {
	const { Client } = require("pg");
	const snapshot = JSON.parse(fs.readFileSync(SNAPSHOT_FILE, "utf8"));
	const client = new Client({ connectionString, ssl: false });
	await client.connect();
	const problems = [];
	try {
		const registered = await client
			.query("SELECT count(*)::int AS n FROM public.knex_migrations")
			.then((r) => r.rows[0].n)
			.catch(() => 0);
		if (registered !== migrationFiles().length) {
			problems.push(`knex_migrations tem ${registered} de ${migrationFiles().length} migrações`);
		}
		const tables = (await client.query("SELECT table_name AS v FROM information_schema.tables WHERE table_schema = 'public'")).rows.map((r) => r.v);
		const functions = (await client.query("SELECT proname AS v FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public'")).rows.map((r) => r.v);
		const canRead = await client.query("SELECT has_table_privilege('service_role', 'public.usuarios', 'SELECT') AS ok").then((r) => r.rows[0].ok).catch(() => false);
		if (!canRead) problems.push("service_role sem acesso às tabelas de public");
		for (const table of snapshot.tables) if (!tables.includes(table)) problems.push(`tabela ausente: ${table}`);
		for (const fn of snapshot.functions) if (!functions.includes(fn.split("(")[0])) problems.push(`função ausente: ${fn.split("(")[0]}`);
	} finally {
		await client.end();
	}
	if (problems.length > 0) {
		throw new OutOfSyncError(`Banco local fora de sincronia com as migrações (${problems.slice(0, 5).join("; ")}${problems.length > 5 ? "; ..." : ""}). Rode: npm run db:test:migrate`);
	}
}

async function check() {
	await assertSchemaReady();
	console.log("Banco local em sincronia com as migrações.");
}

// A imagem atual do Supabase local não dá acesso a service_role em tabelas novas de public (projetos antigos dão,
// por privilégios padrão). Sem isso a API devolve "permission denied". audit_logs fica de fora: a migração
// 202607260002 só concede INSERT e SELECT a service_role, e o teste não pode ampliar isso.
async function grantServiceRole(knex) {
	const { rows } = await knex.raw("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> 'audit_logs'");
	for (const { t } of rows) await knex.raw(`GRANT ALL ON public."${t}" TO service_role`);
}

async function waitForPostgrest() {
	const base = process.env.SUPABASE_URL.replace(/\/$/, "");
	const key = process.env.SUPABASE_SERVICE_KEY;
	for (let attempt = 0; attempt < 15; attempt++) {
		try {
			const res = await fetch(`${base}/rest/v1/audit_logs?limit=0`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
			if (res.status === 200) return;
		} catch {
			// API ainda subindo
		}
		await new Promise((resolve) => setTimeout(resolve, 1000));
	}
	throw new Error("PostgREST local não enxergou audit_logs em 15 s depois do migrate.");
}

async function migrate() {
	const { makeKnex } = require("../test/support/disposable-db");
	const { countRows } = require("../test/support/schema-catalog");
	const knex = makeKnex(process.env.DATABASE_URL);
	try {
		const before = await countRows(knex).catch(() => ({}));
		const [, log] = await knex.migrate.latest();
		console.log(log.length === 0 ? "already up to date" : `${log.length} migrações aplicadas: ${log.join(", ")}`);
		const after = await countRows(knex);
		const changed = Object.keys(after).filter((t) => before[t] !== undefined && before[t] !== after[t]);
		console.log(changed.length === 0 ? "contagem de linhas inalterada" : `linhas mudaram em: ${changed.join(", ")}`);
		await grantServiceRole(knex);
		await knex.raw("NOTIFY pgrst, 'reload schema'");
	} finally {
		await knex.destroy();
	}
	await waitForPostgrest();
	await assertSchemaReady();
}

// Apaga TODOS os dados do banco local. Só roda com --yes (ou CONFIRM_RESET_LOCAL_DB=1).
async function reset() {
	if (!process.argv.includes("--yes") && process.env.CONFIRM_RESET_LOCAL_DB !== "1") {
		console.error("reset apaga todos os dados do banco local. Repita com --yes (ou CONFIRM_RESET_LOCAL_DB=1) para confirmar.");
		process.exit(1);
	}
	const result = spawnSync("supabase", ["db", "reset"], { stdio: "inherit", shell: true, cwd: path.join(__dirname, "..", "..") });
	if (result.status !== 0) throw new Error("supabase db reset falhou.");
	await migrate();
}

async function snapshot() {
	const { withDisposableDb } = require("../test/support/disposable-db");
	const { readCatalog } = require("../test/support/schema-catalog");
	const catalog = await withDisposableDb(async (knex) => {
		await knex.migrate.latest();
		return readCatalog(knex);
	});
	fs.writeFileSync(SNAPSHOT_FILE, `${JSON.stringify(catalog, null, "\t")}\n`);
	console.log(`Snapshot gravado em ${path.relative(process.cwd(), SNAPSHOT_FILE)}: ${Object.entries(catalog).map(([k, v]) => `${k}=${v.length}`).join(" ")}`);
}

const COMMANDS = { check, migrate, reset, snapshot };

async function main() {
	const [command] = process.argv.slice(2);
	if (!COMMANDS[command]) {
		console.error(`Uso: node scripts/db-test.js <${Object.keys(COMMANDS).join("|")}>`);
		process.exit(1);
	}
	const env = loadTestEnv();
	try {
		assertLocalOnly(env);
	} catch (err) {
		console.error(`TRAVA DE BANCO LOCAL: ${err.message}`);
		process.exit(2);
	}
	try {
		await COMMANDS[command]();
	} catch (err) {
		console.error(err.message);
		process.exit(err instanceof OutOfSyncError ? EXIT_OUT_OF_SYNC : 1);
	}
}

if (require.main === module) main();

module.exports = { assertSchemaReady, OutOfSyncError, EXIT_OUT_OF_SYNC };
