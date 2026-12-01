import { expect, test } from "@playwright/test";

// API em produção. Pode ser trocada com LIVE_API_URL.
const API_URL = process.env.LIVE_API_URL || "https://barbearia-workers.mynder.workers.dev";
const OFFLINE_TEXT = "Sem conexao com a internet";

// Testes de leitura: não criam conta, não enviam e-mail e não gravam dados.

test("API responde e o banco está ativo", async ({ request }) => {
	const res = await request.get(`${API_URL}/health/db`);
	expect(res.status()).toBe(200);
	expect(await res.json()).toMatchObject({ ok: true, database: true });
});

test("API aceita requisições do site (CORS)", async ({ request }) => {
	const res = await request.get(`${API_URL}/health/db`, {
		headers: { Origin: process.env.E2E_BASE_URL || "https://barbearia-app.pages.dev" },
	});
	expect(res.headers()["access-control-allow-origin"]).toBeTruthy();
});

test("login com credenciais inválidas mostra erro do servidor, não erro de conexão", async ({ page }) => {
	await page.goto("/login");
	await page.locator('input[type="email"]').fill("teste-inexistente@example.com");
	await page.locator('input[type="password"]').fill("senha-falsa-123");
	await page.locator("form").getByRole("button", { name: "Entrar" }).click();

	// Deve aparecer alguma mensagem de erro vinda do servidor.
	await expect(page.getByText(/Invalid credentials|Nao foi possivel entrar|credenciais/i).first()).toBeVisible();
	// Não pode ser o erro de conexão que o usuário estava vendo.
	await expect(page.getByText(OFFLINE_TEXT)).toHaveCount(0);
});

test("tela de redefinição de senha mostra o desafio antibot para o usuário", async ({ page }) => {
	await page.goto("/forgot-password");
	// O desafio do Cloudflare aparece como iframe. Não tentamos marcar a caixa:
	// contornar a verificação de bot não faz parte do teste.
	// Confere se o widget ocupou espaço na tela (o desafio tem cerca de 65px de altura).
	const container = page.locator('[data-testid="turnstile-container"]');
	await expect(container).toBeVisible();
	await expect.poll(async () => (await container.boundingBox())?.height ?? 0, { timeout: 30000 }).toBeGreaterThan(40);
});

// Teste que ENVIA e-mail real: só roda se você autorizar com as variáveis abaixo.
// E2E_ALLOW_WRITES=1 E2E_TEST_EMAIL=seu-email-de-teste@exemplo.com
const allowWrites = process.env.E2E_ALLOW_WRITES === "1" && process.env.E2E_TEST_EMAIL;

test("pedido de código de redefinição envia e-mail (só com autorização)", async ({ page }) => {
	test.skip(!allowWrites, "Defina E2E_ALLOW_WRITES=1 e E2E_TEST_EMAIL para rodar este teste.");

	await page.goto("/forgot-password");
	await page.locator('input[type="email"]').fill(process.env.E2E_TEST_EMAIL);
	await page.getByRole("button", { name: "Enviar codigo" }).click();

	await expect(page.getByText("Enviamos um codigo de 6 digitos para seu email.")).toBeVisible();
});
