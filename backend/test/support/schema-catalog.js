// Lê o catálogo do Postgres (só SELECT) e devolve listas ordenadas de texto, uma por categoria.
// knex_migrations e knex_migrations_lock ficam de fora.
const QUERIES = {
	tables: `SELECT table_name AS v FROM information_schema.tables
		WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name NOT LIKE 'knex\\_%'`,
	columns: `SELECT table_name || '.' || column_name || ' ' || data_type || ' null=' || is_nullable
			|| ' default=' || COALESCE(column_default, '-') AS v
		FROM information_schema.columns
		WHERE table_schema = 'public' AND table_name NOT LIKE 'knex\\_%'`,
	constraints: `SELECT c.conrelid::regclass::text || ' ' || c.conname || ' ' || pg_get_constraintdef(c.oid) AS v
		FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
		WHERE n.nspname = 'public' AND c.conrelid::regclass::text NOT LIKE 'knex\\_%'`,
	indexes: `SELECT indexdef AS v FROM pg_indexes
		WHERE schemaname = 'public' AND tablename NOT LIKE 'knex\\_%'`,
	functions: `SELECT p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ') secdef='
			|| p.prosecdef || ' md5=' || md5(replace(p.prosrc, chr(13), '')) AS v
		FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
		WHERE n.nspname = 'public'
			AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')`,
	triggers: `SELECT pg_get_triggerdef(t.oid) AS v
		FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
		WHERE n.nspname = 'public' AND NOT t.tgisinternal AND c.relname NOT LIKE 'knex\\_%'`,
};

async function readCatalog(knex) {
	const catalog = {};
	for (const [key, sql] of Object.entries(QUERIES)) {
		const { rows } = await knex.raw(sql);
		catalog[key] = rows.map((r) => r.v).sort();
	}
	return catalog;
}

// Tabelas de negócio e contagem de linhas de cada uma (para provar que nada muda nos dados).
async function countRows(knex) {
	const { rows } = await knex.raw(
		"SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1",
	);
	const counts = {};
	for (const { t } of rows) {
		if (t.startsWith("knex_")) continue;
		const res = await knex.raw(`SELECT count(*)::int AS n FROM public."${t}"`);
		counts[t] = res.rows[0].n;
	}
	return counts;
}

function diffCatalogs(expected, actual) {
	const out = [];
	for (const key of new Set([...Object.keys(expected), ...Object.keys(actual)])) {
		const exp = new Set(expected[key] || []);
		const act = new Set(actual[key] || []);
		for (const v of exp) if (!act.has(v)) out.push(`- [${key}] falta: ${v}`);
		for (const v of act) if (!exp.has(v)) out.push(`+ [${key}] a mais: ${v}`);
	}
	return out;
}

module.exports = { readCatalog, countRows, diffCatalogs };
