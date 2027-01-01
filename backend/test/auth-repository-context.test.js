const t = require("tap");
const { execFileSync } = require("child_process");
const { loadTestEnv, assertLocalOnly } = require("./support/local-guard");

loadTestEnv();
assertLocalOnly();

const fx = require("./support/fixtures");

t.setTimeout(120000);

const DEFAULT_SHOP = "11111111-1111-4111-8111-111111111111";
const DEFAULT_PROFISSIONAL = "22222222-2222-4222-8222-222222222222";

// O env é lido na carga do módulo: o repositório real roda em processo filho com o NODE_ENV desejado, contra o banco local.
function findByIdIn(nodeEnv, userId) {
	const script = `require("./src/repositories/authRepository").findById(process.argv[1]).then(u => console.log(JSON.stringify({ negocio_id: u.negocio_id, profissional_id: u.profissional_id, role: u.role })))`;
	const out = execFileSync(process.execPath, ["-r", "tsx/cjs", "-e", script, userId], {
		cwd: require("path").join(__dirname, ".."),
		env: { ...process.env, NODE_ENV: nodeEnv, DEFAULT_NEGOCIO_ID: DEFAULT_SHOP, DEFAULT_PROFISSIONAL_ID: DEFAULT_PROFISSIONAL },
		encoding: "utf8",
	});
	return JSON.parse(out.trim().split("\n").pop());
}

async function withUserWithoutWorkspace(t, fn) {
	const before = await fx.countAllTables();
	const ctx = fx.createFixtureContext();
	try {
		await fn(await fx.createUser(ctx));
	} finally {
		await fx.cleanup(ctx);
	}
	await fx.assertNoResidue(ctx);
	t.same(await fx.countAllTables(), before, "sem resíduo no banco");
}

t.test("production never assigns the development default workspace", (t) =>
	withUserWithoutWorkspace(t, async (user) => {
		const loaded = findByIdIn("production", user.id);
		t.equal(loaded.negocio_id, null);
		t.equal(loaded.profissional_id, null);
		t.equal(loaded.role, "admin");
	}),
);

t.test("outside production the same user does get the default workspace", (t) =>
	withUserWithoutWorkspace(t, async (user) => {
		const loaded = findByIdIn("test", user.id);
		t.equal(loaded.negocio_id, DEFAULT_SHOP);
		t.equal(loaded.profissional_id, DEFAULT_PROFISSIONAL);
	}),
);
