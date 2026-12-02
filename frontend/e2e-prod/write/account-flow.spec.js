import { expect, test } from "@playwright/test";

// ATENÇÃO: acessa PRODUÇÃO e CRIA uma conta real. Roda só por `npm run test:prod:write`, que exige
// ALLOW_PROD_TESTS=1, E2E_ALLOW_WRITES=1, E2E_TEST_EMAIL e E2E_TEST_PASSWORD (conferidos por scripts/prod-guard.js).
const email = process.env.E2E_TEST_EMAIL;
const password = process.env.E2E_TEST_PASSWORD;

test.describe("fluxo de conta (cria dados reais)", () => {
	test("cadastro cria a conta e o login entra no sistema", async ({ page }) => {
		await page.goto("/login");
		await page.getByRole("button", { name: "Criar acesso" }).click();

		await page.locator('input[type="email"]').fill(email);
		await page.locator('input[type="password"]').fill(password);
		await page.locator("form").getByRole("button", { name: "Criar conta" }).click();

		// Depois do cadastro o sistema deve sair da tela de acesso (ou mostrar a agenda).
		await expect(page).not.toHaveURL(/\/login$/, { timeout: 30000 });
		await expect(page.getByText(/Sem conexao|Nao foi possivel/i)).toHaveCount(0);
	});

	test("login com a conta criada entra no sistema", async ({ page }) => {
		await page.goto("/login");
		await page.locator('input[type="email"]').fill(email);
		await page.locator('input[type="password"]').fill(password);
		await page.locator("form").getByRole("button", { name: "Entrar" }).click();

		await expect(page).not.toHaveURL(/\/login$/, { timeout: 30000 });
		await expect(page.getByText(/Sem conexao|Credenciais|Invalid credentials/i)).toHaveCount(0);
	});
});
