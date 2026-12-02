// Runner da suíte do backend: descobre todos os backend/test/**/*.test.*, roda um por vez
// contra o Supabase local e falha se algum arquivo não rodar, falhar, pular ou não imprimir resumo.
// Uso: node scripts/run-tests.js [arquivo...] | --list | --verbose
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const { assertLocalOnly, loadTestEnv } = require("../test/support/local-guard");
const { assertSchemaReady, OutOfSyncError, EXIT_OUT_OF_SYNC } = require("./db-test");

const backendDir = path.join(__dirname, "..");
const testDir = path.join(backendDir, "test");
const TEST_RE = /\.test\.(js|cjs|mjs|ts)$/;
const CODE_RE = /\.(js|cjs|mjs|ts)$/;
const SUMMARY_RE = /^# \{ (.+) \}\r?$/gm;
const TIMEOUT_MS = 180000;

function walk(dir) {
	return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		if (entry.name === "node_modules" || entry.name === "support") return [];
		const full = path.join(dir, entry.name);
		return entry.isDirectory() ? walk(full) : [full];
	});
}

function discover() {
	const all = walk(testDir);
	const stray = all.filter((f) => CODE_RE.test(f) && !TEST_RE.test(f));
	if (stray.length > 0) {
		console.error(`Arquivos de código em test/ fora de support/ e sem o sufixo .test: ${stray.map((f) => path.relative(backendDir, f)).join(", ")}`);
		process.exit(1);
	}
	return all.filter((f) => TEST_RE.test(f)).sort();
}

function parseSummary(output) {
	const matches = [...output.matchAll(SUMMARY_RE)];
	if (matches.length === 0) return null;
	const counts = { total: 0, pass: 0, fail: 0, skip: 0, todo: 0 };
	for (const [, key, value] of matches[matches.length - 1][1].matchAll(/(\w+):\s*(\d+)/g)) {
		if (key in counts) counts[key] = Number(value);
	}
	return counts;
}

function runFile(file, env) {
	return new Promise((resolve) => {
		const started = Date.now();
		let output = "";
		let timedOut = false;
		const child = spawn(process.execPath, [require.resolve("tsx/cli"), file], {
			cwd: backendDir,
			env,
			stdio: ["ignore", "pipe", "pipe"],
		});
		const timer = setTimeout(() => {
			timedOut = true;
			child.kill();
		}, TIMEOUT_MS);
		child.stdout.on("data", (d) => (output += d));
		child.stderr.on("data", (d) => (output += d));
		child.on("close", (code) => {
			clearTimeout(timer);
			const counts = parseSummary(output);
			const ok = !timedOut && code === 0 && counts !== null && counts.total > 0 && counts.fail === 0 && counts.skip === 0 && counts.todo === 0;
			resolve({ file, code, counts, ok, timedOut, output, ms: Date.now() - started });
		});
	});
}

async function main() {
	const args = process.argv.slice(2);
	const verbose = args.includes("--verbose");
	const listOnly = args.includes("--list");
	const requested = args.filter((a) => !a.startsWith("--"));

	const env = loadTestEnv();
	try {
		assertLocalOnly(env);
	} catch (err) {
		console.error(`TRAVA DE BANCO LOCAL: ${err.message}`);
		process.exit(2);
	}

	try {
		await assertSchemaReady();
	} catch (err) {
		if (!(err instanceof OutOfSyncError)) throw err;
		console.error(err.message);
		process.exit(EXIT_OUT_OF_SYNC);
	}

	const discovered = discover();
	if (discovered.length === 0) {
		console.error("Nenhum arquivo de teste encontrado.");
		process.exit(1);
	}
	if (listOnly) {
		for (const f of discovered) console.log(path.relative(backendDir, f).split(path.sep).join("/"));
		return;
	}
	const files = requested.length > 0 ? requested.map((r) => path.resolve(backendDir, r)) : discovered;

	const results = [];
	for (const file of files) {
		const result = await runFile(file, env);
		results.push(result);
		if (!result.ok || verbose) process.stdout.write(result.output);
	}

	console.log("\narquivo | total | pass | fail | skip | ms");
	for (const r of results) {
		const c = r.counts || { total: "?", pass: "?", fail: "?", skip: "?" };
		const status = r.ok ? "" : r.timedOut ? "  <- TIMEOUT" : "  <- FALHOU";
		console.log(`${path.relative(testDir, r.file).split(path.sep).join("/")} | ${c.total} | ${c.pass} | ${c.fail} | ${c.skip} | ${r.ms}${status}`);
	}

	const sum = (key) => results.reduce((n, r) => n + (r.counts ? r.counts[key] : 0), 0);
	const approved = results.filter((r) => r.ok).length;
	const failed = results.length - approved;
	console.log(
		`ARQUIVOS descobertos=${files.length} executados=${results.length} aprovados=${approved} falharam=${failed} | asserts total=${sum("total")} fail=${sum("fail")} skip=${sum("skip")} todo=${sum("todo")}`,
	);
	if (results.length !== files.length || failed > 0) process.exit(1);
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
