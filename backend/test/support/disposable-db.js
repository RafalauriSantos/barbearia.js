const crypto = require("crypto");
const path = require("path");
const { Client } = require("pg");
const knexFactory = require("knex");
const { assertLocalOnly } = require("./local-guard");

const NAME_RE = /^barbearia_chain_test_[0-9]{14}_[0-9a-f]{6}$/;
const MIGRATIONS_DIR = path.join(__dirname, "..", "..", "db", "migrations");

function urlForDatabase(name) {
	const url = new URL(process.env.DATABASE_URL);
	url.pathname = `/${name}`;
	return url.toString();
}

function newName() {
	const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
	return `barbearia_chain_test_${stamp}_${crypto.randomBytes(3).toString("hex")}`;
}

function assertName(name) {
	if (!NAME_RE.test(name)) throw new Error(`Nome de banco descartável inválido: ${name}`);
}

async function withAdmin(fn) {
	const client = new Client({ connectionString: urlForDatabase("postgres"), ssl: false });
	await client.connect();
	try {
		return await fn(client);
	} finally {
		await client.end();
	}
}

// Descarta bancos descartáveis com mais de 1 hora (sobras de execuções interrompidas).
async function dropStale(admin) {
	const { rows } = await admin.query("SELECT datname FROM pg_database WHERE datname LIKE 'barbearia\_chain\_test\_%'");
	for (const { datname } of rows) {
		if (!NAME_RE.test(datname)) continue;
		const stamp = datname.slice("barbearia_chain_test_".length, "barbearia_chain_test_".length + 14);
		const created = Date.UTC(+stamp.slice(0, 4), +stamp.slice(4, 6) - 1, +stamp.slice(6, 8), +stamp.slice(8, 10), +stamp.slice(10, 12), +stamp.slice(12, 14));
		if (Date.now() - created > 60 * 60 * 1000) {
			await admin.query(`DROP DATABASE IF EXISTS "${datname}" WITH (FORCE)`);
		}
	}
}

function makeKnex(connection) {
	return knexFactory({
		client: "pg",
		connection: { connectionString: connection, ssl: false },
		pool: { min: 0, max: 2 },
		migrations: { directory: MIGRATIONS_DIR, extension: "js" },
	});
}

// Cria um banco vazio no Postgres local, entrega uma instância knex e descarta o banco no fim.
async function withDisposableDb(fn) {
	assertLocalOnly();
	const name = newName();
	assertName(name);
	await withAdmin(async (admin) => {
		await dropStale(admin);
		await admin.query(`CREATE DATABASE "${name}" TEMPLATE template0`);
	});
	const knex = makeKnex(urlForDatabase(name));
	try {
		return await fn(knex, name);
	} finally {
		await knex.destroy();
		await withAdmin((admin) => admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`));
	}
}

module.exports = { withDisposableDb, makeKnex, urlForDatabase, MIGRATIONS_DIR };
