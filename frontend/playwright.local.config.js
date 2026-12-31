import { defineConfig, devices } from "@playwright/test";
import { assertLocalUrl } from "./e2e-local/support/local-only.js";

// Suíte de navegador REAL e LOCAL da tela Agenda: Vite (5173) + back end (porta de VITE_API_URL) + Supabase local.
// A trava abaixo roda antes de qualquer servidor ou página: destino que não for local aborta com erro.
const apiUrl = process.env.VITE_API_URL || "http://127.0.0.1:3000";
assertLocalUrl("VITE_API_URL", apiUrl);
const apiPort = new URL(apiUrl).port || "3000";

export default defineConfig({
	testDir: "./e2e-local",
	testMatch: "**/*.spec.js",
	outputDir: "./test-results/e2e-local",
	fullyParallel: false,
	workers: 1,
	timeout: 60000,
	expect: { timeout: 15000 },
	retries: 0,
	reporter: "list",
	use: {
		baseURL: "http://127.0.0.1:5173",
		trace: "retain-on-failure",
		screenshot: "only-on-failure",
	},
	projects: [
		{ name: "desktop-chromium", use: { ...devices["Desktop Chrome"] } },
		{ name: "mobile-chromium", use: { ...devices["Pixel 7"] } },
	],
	webServer: [
		{
			// Nunca reaproveita um servidor que já esteja na porta: o back end precisa ser o de teste local.
			command: "node e2e-local/support/start-backend.js",
			url: `${apiUrl}/health`,
			reuseExistingServer: false,
			timeout: 60000,
			env: { PORT: apiPort },
		},
		{
			command: "node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5173",
			url: "http://127.0.0.1:5173",
			reuseExistingServer: false,
			timeout: 120000,
			env: { VITE_API_URL: apiUrl, VITE_TURNSTILE_SITE_KEY: "", VITE_SENTRY_DSN: "" },
		},
		{
			// Mesmo front end, mas com a API apontada para uma porta sem ninguém ouvindo: falha de rede real (autenticacao.spec.js).
			command: "node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5174",
			url: "http://127.0.0.1:5174",
			reuseExistingServer: false,
			timeout: 120000,
			env: { VITE_API_URL: "http://127.0.0.1:4999", VITE_TURNSTILE_SITE_KEY: "", VITE_SENTRY_DSN: "" },
		},
	],
});
