const t = require("tap");
const fs = require("fs");
const path = require("path");
const { loadTestEnv, assertLocalOnly } = require("./support/local-guard");

loadTestEnv();
assertLocalOnly();

const { withDisposableDb, MIGRATIONS_DIR } = require("./support/disposable-db");
const { readCatalog, countRows, diffCatalogs } = require("./support/schema-catalog");

const SNAPSHOT = require("./support/schema-after-chain.snapshot.json");
const SCHEMA_SQL = fs.readFileSync(path.join(__dirname, "..", "db", "schema.sql"), "utf8");
const migrationFiles = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".js")).sort();

t.setTimeout(240000);

t.test("cadeia de migrações roda do zero em banco vazio (critério 6)", async (t) => {
	await withDisposableDb(async (knex) => {
		const [batch, log] = await knex.migrate.latest();
		t.equal(batch, 1);
		t.same(log, migrationFiles, "aplicou todas as migrações, na ordem dos arquivos");

		const catalog = await readCatalog(knex);
		t.same(diffCatalogs(SNAPSHOT, catalog), [], "catálogo final igual ao snapshot revisado");
		t.equal(catalog.tables.length, 22);
	});
});

t.test("segunda execução não aplica nada e não muda os dados (critério 7a)", async (t) => {
	await withDisposableDb(async (knex) => {
		await knex.migrate.latest();
		await knex("usuarios").insert({ email: "chain-test@fixtures.invalid", nome: "Chain Test", senha_hash: "x" });
		const before = await countRows(knex);
		const [batch, log] = await knex.migrate.latest();
		t.equal(log.length, 0);
		t.equal(batch, 1);
		t.same(await countRows(knex), before);
		t.equal(before.usuarios, 1);
	});
});

t.test("banco que já registrou as migrações não executa nada novo (critério 7b)", async (t) => {
	await withDisposableDb(async (knex) => {
		// Reproduz o estado de um banco antigo: schema.sql aplicado e as migrações só registradas.
		await knex.raw(SCHEMA_SQL);
		await knex.migrate.currentVersion();
		await knex("knex_migrations").insert(migrationFiles.map((name) => ({ name, batch: 1, migration_time: new Date() })));
		await knex("usuarios").insert({ email: "chain-registered@fixtures.invalid", nome: "Chain Test", senha_hash: "x" });

		const catalogBefore = await readCatalog(knex);
		const countsBefore = await countRows(knex);
		const [, log] = await knex.migrate.latest();
		t.equal(log.length, 0);
		t.same(diffCatalogs(catalogBefore, await readCatalog(knex)), []);
		t.same(await countRows(knex), countsBefore);
	});
});
