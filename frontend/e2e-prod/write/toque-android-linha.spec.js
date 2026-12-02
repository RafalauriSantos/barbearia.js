import { devices, expect, test } from "@playwright/test";

// Bug: no Android, um toque na linha da agenda inverte duas vezes o estado de expandido,
// porque o navegador manda eventos de ponteiro e, logo depois, de mouse de compatibilidade,
// e a linha trata os dois. Resultado: o painel abre, mas a linha volta a fechada.
// Usa a sequência de eventos que o Android envia. Cria e apaga um agendamento de teste:
//   E2E_ALLOW_WRITES=1 E2E_TEST_EMAIL=... E2E_TEST_PASSWORD=...
const email = process.env.E2E_TEST_EMAIL;
const password = process.env.E2E_TEST_PASSWORD;
const allowed = process.env.E2E_ALLOW_WRITES === "1" && email && password;

test.use({ ...devices["Pixel 7"], hasTouch: true });

test.describe("bug: toque na linha da agenda no Android", () => {
	test.skip(!allowed, "Defina E2E_ALLOW_WRITES=1, E2E_TEST_EMAIL e E2E_TEST_PASSWORD.");

	test("um toque expande a linha e abre o agendamento, sem desfazer a expansão", async ({ page }) => {
		page.once("dialog", (d) => d.accept());
		await page.goto("/login");
		await page.locator('input[type="email"]').fill(email);
		await page.locator('input[type="password"]').fill(password);
		await page.locator("form").getByRole("button", { name: "Entrar" }).click();
		await expect(page).not.toHaveURL(/\/login$/, { timeout: 30000 });

		await page.getByRole("button", { name: "Agenda" }).click();
		await page.getByRole("button", { name: "+ Cliente" }).click();
		const nome = `Toque Android ${Date.now()}`;
		await page.getByPlaceholder("Nome do cliente").fill(nome);
		await page.locator('input[type="time"]').fill("07:05");
		await page.locator("form").getByRole("button", { name: "Confirmar" }).click();

		const linha = page.getByRole("button", { name: new RegExp(nome) }).first();
		await expect(linha).toBeVisible({ timeout: 20000 });

		// Sequência de um toque no Android: ponteiro, depois eventos de mouse de compatibilidade.
		const caixa = await linha.boundingBox();
		await linha.evaluate((el, p) => {
			const base = { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y, button: 0, pointerId: 1, pointerType: "touch", isPrimary: true };
			el.dispatchEvent(new PointerEvent("pointerdown", { ...base, buttons: 1 }));
			el.dispatchEvent(new PointerEvent("pointerup", { ...base, buttons: 0 }));
			el.dispatchEvent(new MouseEvent("mousedown", { ...base, buttons: 1, pointerId: undefined }));
			el.dispatchEvent(new MouseEvent("mouseup", { ...base, buttons: 0, pointerId: undefined }));
			el.dispatchEvent(new MouseEvent("click", { ...base, buttons: 0, pointerId: undefined }));
		}, { x: caixa.x + caixa.width / 2, y: caixa.y + caixa.height / 2 });

		// Esperado: a linha fica expandida e o agendamento abre.
		await expect(linha).toHaveAttribute("aria-expanded", "true", { timeout: 5000 });
		await expect(page.getByRole("heading", { name: new RegExp(nome) })).toBeVisible();

		// Limpeza: fecha o painel e remove o agendamento de teste.
		await page.getByRole("button", { name: "Remover" }).click();
		await expect(page.getByRole("button", { name: new RegExp(nome) })).toHaveCount(0, { timeout: 15000 });
	});
});
