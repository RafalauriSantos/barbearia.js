// Trava dos comandos test:prod:*. Esses testes acessam PRODUÇÃO e nunca entram no npm test nem no CI padrão.
// Uso: node scripts/prod-guard.js <read|write>
const mode = process.argv[2];
if (mode !== "read" && mode !== "write") {
	console.error("Uso: node scripts/prod-guard.js <read|write>");
	process.exit(2);
}

const baseUrl = process.env.E2E_BASE_URL || "https://barbearia-app.pages.dev";
const apiUrl = process.env.LIVE_API_URL || "https://barbearia-workers.mynder.workers.dev";

console.log("==============================================================");
console.log("ESTE COMANDO ACESSA PRODUCAO");
console.log(`  site: ${baseUrl}`);
console.log(`  api:  ${apiUrl}`);
console.log(mode === "write" ? "  modo: ESCRITA (cria conta e envia e-mail reais)" : "  modo: leitura");
console.log("==============================================================");

const required = mode === "write"
	? ["ALLOW_PROD_TESTS", "E2E_ALLOW_WRITES", "E2E_TEST_EMAIL", "E2E_TEST_PASSWORD"]
	: ["ALLOW_PROD_TESTS"];
const missing = required.filter((name) => !process.env[name]);
if (process.env.ALLOW_PROD_TESTS && process.env.ALLOW_PROD_TESTS !== "1") missing.push("ALLOW_PROD_TESTS (deve ser 1)");
if (mode === "write" && process.env.E2E_ALLOW_WRITES && process.env.E2E_ALLOW_WRITES !== "1") missing.push("E2E_ALLOW_WRITES (deve ser 1)");

if (missing.length > 0) {
	console.error(`Autorização incompleta. Defina: ${missing.join(", ")}`);
	process.exit(2);
}
