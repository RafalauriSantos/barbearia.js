const t = require("tap");
const path = require("path");
const { execFileSync } = require("child_process");

// O env é lido na carga do módulo: o módulo real roda em processo filho com o ambiente desejado e devolve APP_URL.
function loadAppUrl(overrides) {
	const env = { ...process.env, ...overrides };
	for (const key of Object.keys(overrides)) if (overrides[key] === undefined) delete env[key];
	const script = `console.log(JSON.stringify(require("./src/config/env").env.APP_URL))`;
	const out = execFileSync(process.execPath, ["-r", "tsx/cjs", "-e", script], {
		cwd: path.join(__dirname, ".."),
		env,
		encoding: "utf8",
	});
	return JSON.parse(out.trim().split("\n").pop());
}

const PRODUCTION = { NODE_ENV: "production", JWT_SECRET: "production-test-secret-with-enough-length" };

t.test("production app url falls back from localhost to public frontend", (t) => {
	t.equal(loadAppUrl({ ...PRODUCTION, APP_URL: "http://localhost:5173" }), "https://barbearia-app.pages.dev");
	t.end();
});

t.test("production app url keeps explicit public origin", (t) => {
	t.equal(loadAppUrl({ ...PRODUCTION, APP_URL: "https://app.example.com" }), "https://app.example.com");
	t.end();
});

t.test("production app url overrides old vercel urls", (t) => {
	t.equal(loadAppUrl({ ...PRODUCTION, APP_URL: "https://kurt-barbearia.vercel.app" }), "https://barbearia-app.pages.dev");
	t.end();
});
