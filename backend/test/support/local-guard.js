const fs = require("fs");
const path = require("path");

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);
const CHECKED_VARS = ["DATABASE_URL", "SUPABASE_URL"];
// Chaves que nunca podem vir de produção para dentro da suíte.
const BLANKED_VARS = ["BREVO_API_KEY", "SENTRY_DSN", "TURNSTILE_SECRET_KEY", "SMTP_USER", "SMTP_PASS"];

function hostOf(value) {
	try {
		return new URL(value).hostname;
	} catch {
		return null;
	}
}

// Aborta se qualquer destino não for a máquina local. Só mostra o host, nunca usuário, senha ou chave.
function assertLocalOnly(env = process.env) {
	const problems = [];
	for (const name of CHECKED_VARS) {
		const value = env[name];
		if (!value) {
			problems.push(`${name} ausente`);
			continue;
		}
		const host = hostOf(value);
		if (host === null) {
			problems.push(`${name} não é uma URL válida`);
		} else if (!LOCAL_HOSTS.has(host) || /supabase\.(co|com)/i.test(host)) {
			problems.push(`${name} aponta para host "${host}" (esperado 127.0.0.1/localhost)`);
		}
	}
	if (env.NODE_ENV === "production") problems.push("NODE_ENV=production");
	if (problems.length > 0) {
		throw new Error(`${problems.join("; ")}. Suite abortada, 0 testes executados.`);
	}
}

// Carrega backend/.env.test sem sobrescrever o que o shell/CI já definiu. Nunca lê backend/.env.
function loadTestEnv(env = process.env) {
	const file = path.join(__dirname, "..", "..", ".env.test");
	if (fs.existsSync(file)) {
		require("dotenv").config({ path: file, override: false, processEnv: env, quiet: true });
	}
	if (!env.NODE_ENV) env.NODE_ENV = "test";
	for (const name of BLANKED_VARS) env[name] = "";
	return env;
}

module.exports = { assertLocalOnly, loadTestEnv, LOCAL_HOSTS };
