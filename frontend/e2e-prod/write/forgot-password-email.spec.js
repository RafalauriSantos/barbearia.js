import { expect, test } from "@playwright/test";

// ATENÇÃO: acessa PRODUÇÃO e ENVIA e-mail real. Roda só por `npm run test:prod:write`, que exige
// ALLOW_PROD_TESTS=1, E2E_ALLOW_WRITES=1, E2E_TEST_EMAIL e E2E_TEST_PASSWORD (conferidos por scripts/prod-guard.js).
test("pedido de código de redefinição envia e-mail", async ({ page }) => {
	await page.goto("/forgot-password");
	await page.locator('input[type="email"]').fill(process.env.E2E_TEST_EMAIL);
	await page.getByRole("button", { name: "Enviar codigo" }).click();

	await expect(page.getByText("Enviamos um codigo de 6 digitos para seu email.")).toBeVisible();
});
