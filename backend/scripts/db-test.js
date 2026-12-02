// Comandos de banco para a suíte de testes. Sempre atrás da trava de banco local.
// Uso: node scripts/db-test.js snapshot
const fs = require("fs");
const path = require("path");
const { assertLocalOnly, loadTestEnv } = require("../test/support/local-guard");

const SNAPSHOT_FILE = path.join(__dirname, "..", "test", "support", "schema-after-chain.snapshot.json");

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

const COMMANDS = { snapshot };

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
	await COMMANDS[command]();
}

main().catch((err) => {
	console.error(err.message);
	process.exit(1);
});
