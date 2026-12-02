import { devices, expect, test } from "@playwright/test";

// Bug: no celular, tocar no nome do cliente abre o painel e ele fecha na hora.
// O painel abre no pointerup. Logo depois o navegador manda mousedown, mouseup e click para o
// elemento sob o dedo, que agora é o fundo do painel, e esse clique fecha o painel.
// Só reproduz com o site publicado (código otimizado, painel monta antes do clique). Cria e apaga
// um agendamento de teste, por isso só roda com autorização explícita:
//   E2E_ALLOW_WRITES=1 E2E_TEST_EMAIL=... E2E_TEST_PASSWORD=...
const email = process.env.E2E_TEST_EMAIL;
const password = process.env.E2E_TEST_PASSWORD;
const allowed = process.env.E2E_ALLOW_WRITES === "1" && email && password;

test.use({ ...devices["Pixel 7"], hasTouch: true });

test.describe("bug: painel some ao tocar no nome", () => {
	test.skip(!allowed, "Defina E2E_ALLOW_WRITES=1, E2E_TEST_EMAIL e E2E_TEST_PASSWORD.");

	test("toque real no nome do cliente novo abre o painel e ele continua aberto", async ({ page }) => {
		page.once("dialog", (d) => d.accept());
		await page.goto("/login");
		await page.locator('input[type="email"]').fill(email);
		await page.locator('input[type="password"]').fill(password);
		await page.locator("form").getByRole("button", { name: "Entrar" }).click();
		await expect(page).not.toHaveURL(/\/login$/, { timeout: 30000 });

		await page.getByRole("button", { name: "Agenda" }).click();
		await page.getByRole("button", { name: "+ Cliente" }).click();
		const nome = `Toque Real ${Date.now()}`;
		await page.getByPlaceholder("Nome do cliente").fill(nome);
		const minutos = 8 * 60 + Math.floor(Math.random() * 120) * 5;
		await page.locator('input[type="time"]').fill(`${String(Math.floor(minutos / 60)).padStart(2, "0")}:${String(minutos % 60).padStart(2, "0")}`);
		await page.locator("form").getByRole("button", { name: "Confirmar" }).click();

		const linha = page.getByRole("button", { name: new RegExp(nome) }).first();
		await expect(linha).toBeVisible({ timeout: 20000 });
		await linha.tap();

		// O painel precisa estar aberto e continuar aberto depois dos eventos de compatibilidade.
		await expect(page.getByRole("button", { name: "Salvar itens" })).toBeVisible({ timeout: 5000 });
		await page.waitForTimeout(1500);
		await expect(page.getByRole("button", { name: "Salvar itens" })).toBeVisible();

		// Limpeza: remove o agendamento de teste.
		await page.getByRole("button", { name: "Remover" }).click();
		await expect(page.getByRole("button", { name: new RegExp(nome) })).toHaveCount(0, { timeout: 15000 });
	});
});
