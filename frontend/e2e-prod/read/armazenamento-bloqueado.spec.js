import { devices, expect, test } from "@playwright/test";

// Bug reproduzido: quando o navegador bloqueia o armazenamento (navegadores dentro de apps,
// modo privado, configurações de privacidade), a página de login quebrava inteira com
// "Ocorreu um erro inesperado". Este teste só lê a tela de login (não cria nem altera nada).
test.use({ ...devices["Pixel 7"] });

test("login abre mesmo com armazenamento do navegador bloqueado", async ({ page }) => {
	await page.addInitScript(() => {
		const bloqueia = () => {
			throw new DOMException("Access to storage is not allowed from this context.", "SecurityError");
		};
		Object.defineProperty(window, "localStorage", { get: bloqueia });
		Object.defineProperty(window, "sessionStorage", { get: bloqueia });
	});

	await page.goto("/login");
	await expect(page.locator('input[type="email"]')).toBeVisible({ timeout: 30000 });
	await expect(page.getByText("Ocorreu um erro inesperado")).toHaveCount(0);
});
