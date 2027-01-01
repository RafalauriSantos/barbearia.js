// Sobe o back end real em modo de teste local (Supabase local em 127.0.0.1:55321/55322).
// Uso: node e2e-local/support/start-backend.js   (a porta vem de PORT, padrão 3000)
//
// - Roda com cwd fora de backend/ para o dotenv do servidor não ler backend/.env (que pode apontar para fora).
// - Aborta se o banco ou o Supabase não forem locais (mesma trava da suíte do back end).
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { FAKE_BREVO_URL } from "./fake-brevo-url.js";
import { assertLocalUrl } from "./local-only.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const backendDir = path.resolve(here, "..", "..", "..", "backend");
const { assertLocalOnly, loadTestEnv } = require(path.join(backendDir, "test", "support", "local-guard"));

const env = loadTestEnv({ ...process.env });
env.HOST = "127.0.0.1";
env.PORT = String(Number(process.env.PORT || 3000));
for (const name of ["DEFAULT_NEGOCIO_ID", "DEFAULT_PROFISSIONAL_ID", "RESEND_API_KEY"]) delete env[name];
// E-mail: provedor Brevo apontado ao servidor local (chave fictícia); nada sai da máquina.
assertLocalUrl("BREVO_API_URL", FAKE_BREVO_URL);
Object.assign(env, { EMAIL_PROVIDER: "brevo", BREVO_API_KEY: "xkeysib-test", BREVO_API_URL: FAKE_BREVO_URL });
assertLocalOnly(env);

const tsxCli = require.resolve("tsx/cli", { paths: [backendDir] });
const child = spawn(process.execPath, [tsxCli, path.join(backendDir, "src", "server.ts")], {
	cwd: here,
	env: { ...env, TSX_TSCONFIG_PATH: path.join(backendDir, "tsconfig.json") },
	stdio: "inherit",
});
child.on("exit", (code) => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill());
