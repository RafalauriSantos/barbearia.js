// Sobe o back end real em modo de teste local (Supabase local em 127.0.0.1:55321/55322).
// Uso: node e2e-local/support/start-backend.js   (a porta pública vem de PORT, padrão 3000)
//
// - Roda com cwd fora de backend/ para o dotenv do servidor não ler backend/.env (que pode apontar para fora).
// - Aborta se o banco ou o Supabase não forem locais (mesma trava da suíte do back end).
// - O servidor local (Fastify) só libera GET, HEAD e POST no CORS, então o navegador não consegue enviar
//   PATCH/PUT/DELETE a ele (a API publicada libera). Um repassador de bytes na porta pública corrige só o
//   cabeçalho access-control-allow-methods da resposta; todo pedido chega ao back end real, sem resposta inventada.
import http from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const backendDir = path.resolve(here, "..", "..", "..", "backend");
const { assertLocalOnly, loadTestEnv } = require(path.join(backendDir, "test", "support", "local-guard"));

const publicPort = Number(process.env.PORT || 3000);
const innerPort = publicPort + 1000;

const env = loadTestEnv({ ...process.env });
env.HOST = "127.0.0.1";
env.PORT = String(innerPort);
for (const name of ["DEFAULT_BARBEARIA_ID", "DEFAULT_BARBEIRO_ID"]) delete env[name];
assertLocalOnly(env);

const tsxCli = require.resolve("tsx/cli", { paths: [backendDir] });
const child = spawn(process.execPath, [tsxCli, path.join(backendDir, "src", "server.ts")], {
	cwd: here,
	env: { ...env, TSX_TSCONFIG_PATH: path.join(backendDir, "tsconfig.json") },
	stdio: "inherit",
});
child.on("exit", (code) => process.exit(code ?? 0));

const ALL_METHODS = "GET,HEAD,POST,PUT,PATCH,DELETE";
const relay = http.createServer((req, res) => {
	const upstream = http.request(
		{ host: "127.0.0.1", port: innerPort, method: req.method, path: req.url, headers: req.headers },
		(answer) => {
			const headers = { ...answer.headers };
			if (headers["access-control-allow-methods"]) headers["access-control-allow-methods"] = ALL_METHODS;
			res.writeHead(answer.statusCode, headers);
			answer.pipe(res);
		},
	);
	upstream.on("error", () => {
		res.writeHead(502);
		res.end();
	});
	req.pipe(upstream);
});
relay.listen(publicPort, "127.0.0.1");

function stop() {
	relay.close();
	child.kill();
	process.exit(0);
}
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, stop);
