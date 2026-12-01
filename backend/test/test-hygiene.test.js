const t = require("tap");
const fs = require("fs");
const path = require("path");

const testDir = __dirname;
const SELF = path.basename(__filename);

// Testes da suíte padrão não podem pular, isolar ou marcar como pendente (a regex do critério 3 da spec não pega .skipIf).
const SKIP_RE = /\.skip\(|\.skipIf\(|\.runIf\(|test\.todo|it\.todo|describe\.skip|\.only\(|test\.fixme|\{\s*skip\s*:|todo\s*:/;
const REMOTE_RE = /\.supabase\.(co|com)|workers\.dev|sentry\.io/;
const FORBIDDEN_REQUIRE_RE = /require\(\s*["'][^"']*(knexfile|src\/server)[^"']*["']\s*\)/;
// local-guard.test.js usa hosts remotos fictícios de propósito, para provar que a trava os barra.
const REMOTE_ALLOWLIST = new Set(["local-guard.test.js"]);

function listFiles(dir) {
	return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		if (entry.name === "node_modules" || entry.name === "support") return [];
		const full = path.join(dir, entry.name);
		return entry.isDirectory() ? listFiles(full) : [full];
	});
}

const files = listFiles(testDir).filter((f) => /\.(js|cjs|mjs|ts)$/.test(f) && path.basename(f) !== SELF);

function offenders(regex, skip = () => false) {
	return files
		.filter((f) => !skip(path.basename(f)))
		.filter((f) => fs.readFileSync(f, "utf8").split(/\r?\n/).some((line) => regex.test(line)))
		.map((f) => path.relative(testDir, f));
}

t.test("há arquivos de teste para varrer", async (t) => {
	t.ok(files.length >= 30, `encontrou ${files.length} arquivos`);
});

t.test("sem skip, only, todo ou fixme", async (t) => {
	t.same(offenders(SKIP_RE), []);
});

t.test("sem host remoto nos testes", async (t) => {
	t.same(offenders(REMOTE_RE, (name) => REMOTE_ALLOWLIST.has(name)), []);
});

t.test("nenhum teste carrega knexfile ou src/server (leem o .env de produção)", async (t) => {
	t.same(offenders(FORBIDDEN_REQUIRE_RE), []);
});
