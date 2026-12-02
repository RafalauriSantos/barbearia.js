const t = require("tap");
const path = require("path");
const { spawnSync } = require("child_process");
const { assertLocalOnly } = require("./support/local-guard");

const base = {
	DATABASE_URL: "postgresql://u:p@127.0.0.1:55322/postgres",
	SUPABASE_URL: "http://127.0.0.1:55321",
	NODE_ENV: "test",
};

t.test("trava aceita só destinos locais", async (t) => {
	t.doesNotThrow(() => assertLocalOnly(base));
	t.doesNotThrow(() => assertLocalOnly({ ...base, SUPABASE_URL: "http://localhost:54321" }));
	t.doesNotThrow(() => assertLocalOnly({ ...base, DATABASE_URL: "postgresql://u:p@[::1]:5432/postgres" }));
});

t.test("trava barra host remoto e variações enganosas", async (t) => {
	const remote = [
		"https://exemplo-ficticio.supabase.co",
		"http://127.0.0.1@evil.example",
		"http://localhost.evil.com",
		"http://127.0.0.1.evil.com",
		"not-a-url",
	];
	for (const value of remote) {
		t.throws(() => assertLocalOnly({ ...base, SUPABASE_URL: value }), `SUPABASE_URL ${value}`);
		t.throws(() => assertLocalOnly({ ...base, DATABASE_URL: value }), `DATABASE_URL ${value}`);
	}
});

t.test("trava barra variável ausente e NODE_ENV=production", async (t) => {
	t.throws(() => assertLocalOnly({ ...base, SUPABASE_URL: undefined }), /SUPABASE_URL ausente/);
	t.throws(() => assertLocalOnly({ ...base, DATABASE_URL: "" }), /DATABASE_URL ausente/);
	t.throws(() => assertLocalOnly({ ...base, NODE_ENV: "production" }), /NODE_ENV=production/);
});

t.test("mensagem mostra o host e nunca a senha", async (t) => {
	try {
		assertLocalOnly({ ...base, DATABASE_URL: "postgresql://usuario:segredo123@db.exemplo.supabase.co:5432/postgres" });
		t.fail("deveria lançar");
	} catch (err) {
		t.match(err.message, /db\.exemplo\.supabase\.co/);
		t.notMatch(err.message, /segredo123|usuario/);
	}
});

t.test("runner aborta com host remoto: código 2 e nenhum teste executado", async (t) => {
	const result = spawnSync(process.execPath, [path.join(__dirname, "..", "scripts", "run-tests.js")], {
		cwd: path.join(__dirname, ".."),
		env: { ...process.env, SUPABASE_URL: "https://exemplo-ficticio.supabase.co" },
		encoding: "utf8",
	});
	const output = `${result.stdout}${result.stderr}`;
	t.equal(result.status, 2);
	t.match(output, /exemplo-ficticio\.supabase\.co/);
	t.notMatch(output, /# Subtest/);
});
