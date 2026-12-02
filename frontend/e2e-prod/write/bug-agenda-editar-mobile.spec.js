import { expect, test } from "@playwright/test";

// Reprodução do bug relatado: criar um cliente na Agenda e tocar no nome dele para editar o valor.
// Roda em vários tamanhos de tela. Cria e apaga um agendamento de teste no banco de produção,
// por isso só roda com autorização explícita:
//   E2E_ALLOW_WRITES=1 E2E_TEST_EMAIL=... E2E_TEST_PASSWORD=...
const email = process.env.E2E_TEST_EMAIL;
const password = process.env.E2E_TEST_PASSWORD;
const allowed = process.env.E2E_ALLOW_WRITES === "1" && email && password;

const TELAS = [
	{ nome: "iPhone SE (375x667)", largura: 375, altura: 667 },
	{ nome: "Galaxy S8 (360x740)", largura: 360, altura: 740 },
	{ nome: "Pixel 7 (412x915)", largura: 412, altura: 915 },
	{ nome: "iPad Mini (768x1024)", largura: 768, altura: 1024 },
	{ nome: "Desktop (1280x800)", largura: 1280, altura: 800 },
];

test.describe("bug: editar valor de agendamento em várias telas", () => {
	test.skip(!allowed, "Defina E2E_ALLOW_WRITES=1, E2E_TEST_EMAIL e E2E_TEST_PASSWORD.");

	for (const tela of TELAS) {
		test.describe(tela.nome, () => {
			test.use({ viewport: { width: tela.largura, height: tela.altura } });

			test("cria cliente, toca no nome e abre o formulário de edição", async ({ page }) => {
				const erros = [];
				page.on("pageerror", (e) => erros.push(`pageerror: ${e.message}`));
				page.once("dialog", (d) => d.accept());

				await page.goto("/login");
				await page.locator('input[type="email"]').fill(email);
				await page.locator('input[type="password"]').fill(password);
				await page.locator("form").getByRole("button", { name: "Entrar" }).click();
				await expect(page).not.toHaveURL(/\/login$/, { timeout: 30000 });

				await page.getByRole("button", { name: "Agenda" }).click();
				await page.getByRole("button", { name: "+ Cliente" }).click();

				const nome = `Bug ${tela.largura}x${tela.altura} ${Date.now()}`;
				await page.getByPlaceholder("Nome do cliente").fill(nome);
				// Horário aleatório (08:00 a 18:55, de 5 em 5 minutos) para não colidir com execuções anteriores.
				const minutos = 8 * 60 + Math.floor(Math.random() * 60) * 5;
				const horario = `${String(Math.floor(minutos / 60)).padStart(2, "0")}:${String(minutos % 60).padStart(2, "0")}`;
				await page.locator('input[type="time"]').fill(horario);
				await page.locator("form").getByRole("button", { name: "Confirmar" }).click();

				const linha = page.getByRole("button", { name: new RegExp(nome) }).first();
				await expect(linha).toBeVisible({ timeout: 20000 });
				await linha.click();

				// O painel do agendamento abre e o botão "Ver detalhes" precisa caber na tela.
				await expect(page.getByRole("heading", { name: nome })).toBeVisible({ timeout: 10000 });
				const caixa = await page.getByRole("button", { name: "Ver detalhes" }).boundingBox();
				expect(caixa, "botão Ver detalhes precisa estar visível").not.toBeNull();
				expect(caixa.y + caixa.height, "botão Ver detalhes cortado pela parte de baixo da tela").toBeLessThanOrEqual(tela.altura);

				await page.getByRole("button", { name: "Ver detalhes" }).click();
				await expect(page.getByRole("heading", { name: "Editar atendimento" })).toBeVisible({ timeout: 10000 });
				await expect(page.locator('input[placeholder="40.00"]')).toBeVisible();

				// Limpeza: fecha o formulário e remove o agendamento de teste.
				await page.getByRole("button", { name: "Fechar janela" }).click();
				await linha.click();
				await page.getByRole("button", { name: "Remover" }).click();
				await expect(page.getByRole("button", { name: new RegExp(nome) })).toHaveCount(0, { timeout: 15000 });

				expect(erros, "erros de página durante o fluxo").toEqual([]);
			});
		});
	}
});
