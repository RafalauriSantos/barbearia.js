import { defineConfig, devices } from "@playwright/test";

// Testes ponta a ponta contra o site publicado (sem servidor local e sem mocks).
// Uso: npx playwright test -c playwright.live.config.js
export default defineConfig({
	testDir: "./e2e-live",
	fullyParallel: false,
	timeout: 60000,
	expect: { timeout: 20000 },
	retries: 0,
	reporter: "line",
	use: {
		baseURL: process.env.E2E_BASE_URL || "https://barbearia-app.pages.dev",
		trace: "retain-on-failure",
		screenshot: "only-on-failure",
	},
	projects: [
		{
			name: "live-desktop-chromium",
			use: { ...devices["Desktop Chrome"] },
		},
	],
});
