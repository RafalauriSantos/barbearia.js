import { test, expect } from "@playwright/test";
import { API_URL, createLonelyUser, createSignup, createUnverifiedUser, createWorld, dayKey, loginApi, sql } from "./support/world.js";
import { recordRequests } from "./support/requests.js";
import { openWithSession, API_DOWN_APP_URL } from "./support/session.js";
import { codeSentTo, emailsTo, startMailbox } from "./support/mail.js";
import { row } from "./support/agenda.js";
import { swipe } from "./support/gestures.js";

// Autenticação com navegador, front end, back end e Supabase reais e locais. Sem mock e sem pular teste.
// Os e-mails saem do back end pela API da Brevo para um servidor local (support/mail.js); os códigos lidos
// vêm dessas mensagens. Cada teste cria os próprios dados (identificadores únicos) e apaga tudo no fim.

const TURNSTILE_DUMMY = "dummy-turnstile-token";
const PENDING_EMAIL_KEY = "gestor_barbearia_pending_verification_email";
const SESSION_EXPIRED_EVENT = "gestor-barbearia:session-expired";
const OFFLINE_MESSAGE = "Sem conexao com a internet ou a API esta indisponivel. Tente novamente.";

let mailbox;
test.beforeAll(async () => {
	mailbox = await startMailbox();
});
test.afterAll(async () => {
	await mailbox.close();
});

let owned = [];
test.beforeEach(() => {
	owned = [];
	mailbox.state.mode = "ok";
	mailbox.state.delayMs = 0;
});
test.afterEach(async () => {
	for (const item of owned) await item.cleanup();
});
async function own(item) {
	const created = await item;
	owned.push(created);
	return created;
}

// `writes()` não lista /auth, então os corpos dos pedidos de autenticação saem de `all()`.
const postsTo = (requests, path) => requests.all().filter((r) => r.method === "POST" && r.path === path);

// Cadastra pela tela e devolve a resposta real do pedido de cadastro.
async function signUpThroughScreen(page, signup) {
	await page.goto("/login");
	await page.getByRole("button", { name: "Criar acesso" }).click();
	await page.locator('input[type="email"]').fill(signup.email);
	await page.locator('input[type="password"]').fill(signup.password);
	const registered = page.waitForResponse((r) => r.url() === `${API_URL}/auth/register`);
	await page.getByRole("button", { name: "Criar conta" }).click();
	return registered;
}

async function resendCodeByApi(email) {
	const response = await fetch(`${API_URL}/auth/resend-code`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ email, turnstileToken: TURNSTILE_DUMMY }),
	});
	expect(response.status).toBe(200);
}

// Entra por /verify-code com o e-mail pendente guardado na sessão do navegador, como a tela de cadastro deixa.
async function openVerifyPage(page, email) {
	await page.addInitScript(([key, value]) => window.sessionStorage.setItem(key, value), [PENDING_EMAIL_KEY, email]);
	await page.goto("/verify-code");
}

// ----------------------------------------------------------------------------------------------
// LoginPage
// ----------------------------------------------------------------------------------------------

test("LoginPage: abre o modo de cadastro pela query string", async ({ page }) => {
	await page.goto("/login?mode=signup");
	await expect(page.getByRole("button", { name: "Criar conta" })).toBeVisible();
	await expect(page.getByText("Confirmar senha")).toHaveCount(0);
});

test("LoginPage: cadastro envia o código por e-mail e não o mostra na tela", async ({ page }) => {
	const signup = await own(createSignup());
	const requests = recordRequests(page);

	const registered = await signUpThroughScreen(page, signup);
	const body = await registered.json();

	// O back end local devolve o código no corpo (só fora de produção); a tela não pode mostrá-lo.
	expect(body.verificationCode).toMatch(/^\d{6}$/);
	await expect(page).toHaveURL(/\/verify-code$/);
	expect(await codeSentTo(mailbox, signup.email)).toBe(body.verificationCode);
	await expect(page.locator("body")).not.toContainText(body.verificationCode);
	await expect(page.locator("body")).not.toContainText(/verify-email/i);
	expect(await page.evaluate((key) => window.sessionStorage.getItem(key), PENDING_EMAIL_KEY)).toBe(signup.email);
	expect(postsTo(requests, "/auth/register")[0].body).toEqual({ email: signup.email, password: signup.password, turnstileToken: TURNSTILE_DUMMY });

	await page.getByRole("link", { name: "Ir para login" }).click();
	await expect(page).toHaveURL(/\/login$/);
	await expect(page.getByRole("link", { name: "Esqueci minha senha" })).toBeVisible();
});

test("LoginPage: sem a API, o login mostra a mensagem de conexão", async ({ page }) => {
	const failed = [];
	page.on("requestfailed", (request) => failed.push(new URL(request.url()).pathname));

	await page.goto(`${API_DOWN_APP_URL}/login`);
	await page.locator('input[type="email"]').fill("cliente@fixtures.invalid");
	await page.locator('input[type="password"]').fill("SenhaTeste123");
	await page.locator("form").getByRole("button", { name: "Entrar", exact: true }).click();

	await expect(page.getByText(OFFLINE_MESSAGE)).toBeVisible();
	expect(failed).toContain("/auth/login");
});

// ----------------------------------------------------------------------------------------------
// ForgotPasswordPage
// ----------------------------------------------------------------------------------------------

test("ForgotPasswordPage: pede o código, redefine a senha e não mostra o código devolvido", async ({ page }) => {
	const lonely = await own(createLonelyUser());
	const { email, password: oldPassword } = lonely.user;
	const requests = recordRequests(page);

	const forgot = page.waitForResponse((r) => r.url() === `${API_URL}/auth/forgot-password`);
	await page.goto(`/forgot-password?email=${encodeURIComponent(email)}`);
	await page.getByRole("button", { name: "Enviar codigo" }).click();
	const { resetCode } = await (await forgot).json();

	await expect(page.getByText("Enviamos um codigo de 6 digitos para seu email.")).toBeVisible();
	const code = await codeSentTo(mailbox, email);
	expect(code).toBe(resetCode);
	expect(postsTo(requests, "/auth/forgot-password")[0].body).toEqual({ email, turnstileToken: TURNSTILE_DUMMY });
	await expect(page.locator("body")).not.toContainText(resetCode);
	await expect(page.getByLabel("Email")).toHaveCount(0);
	expect(await page.locator("input").evaluateAll((inputs) => inputs.map((i) => i.value))).not.toContain(email);

	await page.getByLabel("Codigo de 6 digitos").fill(code);
	await page.getByLabel("Nova senha").fill("NovaSenha123");
	await expect(page.getByLabel("Confirmar nova senha")).toHaveCount(0);
	await page.getByRole("button", { name: "Salvar nova senha" }).click();
	await expect(page.getByText("Senha alterada com sucesso. Agora voce ja pode entrar.")).toBeVisible();
	expect(postsTo(requests, "/auth/reset-password")[0].body).toEqual({ email, code, password: "NovaSenha123" });

	// Efeito real: a senha nova entra e a antiga não.
	expect((await loginApi({ email, password: "NovaSenha123" })).accessToken).toBeTruthy();
	await expect(loginApi({ email, password: oldPassword })).rejects.toThrow("HTTP 401");
});

test("ForgotPasswordPage: se o envio do e-mail falha, mostra o erro e continua no passo do e-mail", async ({ page }) => {
	const lonely = await own(createLonelyUser());
	const { email } = lonely.user;
	mailbox.state.mode = "error";
	mailbox.state.status = 503;
	mailbox.state.message = "provider down";

	await page.goto("/forgot-password");
	await page.locator('input[type="email"]').fill(email);
	await page.getByRole("button", { name: "Enviar codigo" }).click();

	await expect(page.getByText("Erro ao processar a recuperacao de senha. Por favor, tente novamente mais tarde.")).toBeVisible();
	expect(emailsTo(mailbox, email)).toHaveLength(1);
	await expect(page.locator('input[type="email"]')).toBeVisible();
	await expect(page.locator('input[id="password-reset-code"]')).not.toBeVisible();
});

// ----------------------------------------------------------------------------------------------
// VerifyCodePage
// ----------------------------------------------------------------------------------------------

test("VerifyCodePage: usa o e-mail guardado sem mostrá-lo e confirma o código recebido", async ({ page }) => {
	const pending = await own(createUnverifiedUser());
	const { email, id } = pending.user;
	// Código real pela API (o mesmo que a tela de cadastro dispara) e leitura da mensagem recebida.
	await resendCodeByApi(email);
	const code = await codeSentTo(mailbox, email);

	await openVerifyPage(page, email);
	await expect(page.getByLabel("Email")).toHaveCount(0);
	expect(await page.locator("input").evaluateAll((inputs) => inputs.map((i) => i.value))).not.toContain(email);

	const requests = recordRequests(page);
	await page.getByLabel("Codigo de 6 digitos").fill(code);
	await page.getByRole("button", { name: "Confirmar codigo" }).click();

	await expect(page).toHaveURL(/\/app$/);
	expect(postsTo(requests, "/auth/verify-code")[0].body).toEqual({ email, code });
	const [verified] = await sql("SELECT email_verificado_em FROM usuarios WHERE id = $1", [id]);
	expect(verified.email_verificado_em).not.toBeNull();
	expect(await page.evaluate((key) => window.sessionStorage.getItem(key), PENDING_EMAIL_KEY)).toBeNull();
});

// ----------------------------------------------------------------------------------------------
// TurnstileWidget (em 127.0.0.1 a tela usa o token de teste, sem carregar o desafio da Cloudflare)
// ----------------------------------------------------------------------------------------------

test("TurnstileWidget: o contêiner existe nas telas que o usam", async ({ page }) => {
	await page.goto("/login?mode=signup");
	await expect(page.getByTestId("turnstile-container")).toBeAttached();
	await page.goto("/forgot-password");
	await expect(page.getByTestId("turnstile-container")).toBeAttached();
	await openVerifyPage(page, "cliente@fixtures.invalid");
	await expect(page.getByTestId("turnstile-container")).toBeAttached();
});

test("TurnstileWidget: entrega o token de teste ao reenviar o código, e o back end o aceita", async ({ page }) => {
	const pending = await own(createUnverifiedUser());
	const { email, id } = pending.user;
	// Primeiro código pela API; depois envelhece no banco para o reenvio da tela passar do limite de 60 s.
	await resendCodeByApi(email);
	await codeSentTo(mailbox, email);
	await sql("UPDATE email_verification_codes SET criado_em = criado_em - interval '2 minutes' WHERE user_id = $1", [id]);

	// Na tela de confirmação o token começa vazio: só o widget (onSuccess) o preenche.
	await openVerifyPage(page, email);
	const requests = recordRequests(page);
	await page.getByRole("button", { name: "Reenviar codigo" }).click();

	await expect(page.getByText("Reenviamos um novo codigo.")).toBeVisible();
	expect(postsTo(requests, "/auth/resend-code")[0].body).toEqual({ email, turnstileToken: TURNSTILE_DUMMY });
	await codeSentTo(mailbox, email, 2);
});

// ----------------------------------------------------------------------------------------------
// AuthContext
// ----------------------------------------------------------------------------------------------

const storedSession = (page) =>
	page.evaluate(() => ({
		token: localStorage.getItem("gestor_barbearia_access_token"),
		snapshot: localStorage.getItem("gestor_barbearia_auth_user_v2"),
	}));

test("AuthContext: o evento de sessão expirada limpa o usuário e o armazenamento", async ({ page }) => {
	const lonely = await own(createLonelyUser());
	await openWithSession(page, lonely.session);
	await expect(page).toHaveURL(/\/app$/);
	await expect.poll(async () => (await storedSession(page)).snapshot).not.toBeNull();
	expect((await storedSession(page)).token).toBe(lonely.session.accessToken);

	await page.evaluate((name) => window.dispatchEvent(new Event(name)), SESSION_EXPIRED_EVENT);

	await expect(page).toHaveURL(/\/login/);
	expect(await storedSession(page)).toEqual({ token: null, snapshot: null });
});

test("localStorage: chaves _v1 no formato antigo são descartadas e a fila offline antiga nunca chega à API", async ({ page }) => {
	const world = await own(createWorld());
	const scope = `user:${world.owner.id}:shop:${world.shop.id}:profissional:${world.ownerProfissional.id}`;
	const old = {
		gestor_barbearia_auth_user_v1: JSON.stringify({ id: world.owner.id, role: "admin", barbearia_id: world.shop.id, barbeiro_id: world.ownerProfissional.id }),
		gestor_barbearia_data_cache_v1: JSON.stringify({ version: 1, scopes: { [scope]: { agenda: { savedAt: Date.now(), value: [{ client_name: "Cache Antigo", barbeiro_id: world.ownerProfissional.id }] } } } }),
		gestor_barbearia_offline_appointment_queue_v1: JSON.stringify([
			{ id: "offline-appt-antigo", type: "create", scope, payload: { client_name: "Fila Antiga", day_key: dayKey(0), time_slot: "11:00", value: 10, barbeiro_id: world.ownerProfissional.id } },
		]),
	};
	await page.addInitScript((entries) => {
		if (window.sessionStorage.getItem("e2e-local-v1")) return;
		window.sessionStorage.setItem("e2e-local-v1", "1");
		for (const [key, value] of Object.entries(entries)) window.localStorage.setItem(key, value);
	}, old);
	const requests = recordRequests(page);
	await openWithSession(page, world.session);

	await expect(page).toHaveURL(/\/app$/);
	await expect(page.locator(".profile-shop")).toHaveText(`Barbearia ${world.ctx.runId}`);
	await expect(page.getByText("Fila Antiga")).toHaveCount(0);
	await expect(page.getByText("Cache Antigo")).toHaveCount(0);
	const kept = await page.evaluate((keys) => keys.map((key) => localStorage.getItem(key)), Object.keys(old));
	expect(kept).toEqual([null, null, null]);
	expect(await storedSession(page)).toMatchObject({ token: world.session.accessToken });
	expect(requests.writes()).toEqual([]);
	expect(await sql("SELECT 1 FROM agendamentos WHERE cliente_nome = 'Fila Antiga'")).toHaveLength(0);
});

test("AuthContext: sessão revogada no servidor derruba o usuário ao recarregar", async ({ page }) => {
	const lonely = await own(createLonelyUser());
	await openWithSession(page, lonely.session);
	await expect.poll(async () => (await storedSession(page)).snapshot).not.toBeNull();

	// Sai no servidor (a versão do token muda): o token de acesso e o de renovação da página deixam de valer.
	const out = await fetch(`${API_URL}/auth/logout`, { method: "POST", headers: { Authorization: `Bearer ${lonely.session.accessToken}` } });
	expect(out.ok).toBe(true);
	await page.reload();

	await expect(page).toHaveURL(/\/login/);
	expect(await storedSession(page)).toEqual({ token: null, snapshot: null });
});

test("AuthContext: mantém a sessão guardada quando a API está inacessível", async ({ page }) => {
	const lonely = await own(createLonelyUser());
	// Sessão real: o retrato do usuário é o que a própria API devolve em /auth/me.
	const me = await fetch(`${API_URL}/auth/me`, { headers: { Authorization: `Bearer ${lonely.session.accessToken}` } });
	const snapshot = JSON.stringify(await me.json());
	await page.addInitScript(({ accessToken, refreshToken, snapshot }) => {
		localStorage.setItem("gestor_barbearia_access_token", accessToken);
		localStorage.setItem("gestor_barbearia_refresh_token", refreshToken);
		localStorage.setItem("gestor_barbearia_auth_user_v2", snapshot);
	}, { ...lonely.session, snapshot });
	const failed = page.waitForEvent("requestfailed", (r) => new URL(r.url()).pathname === "/auth/me");

	await page.goto(`${API_DOWN_APP_URL}/app`);
	await failed;

	await expect(page).toHaveURL(/\/app$/);
	expect(await storedSession(page)).toEqual({ token: lonely.session.accessToken, snapshot });
});

// ----------------------------------------------------------------------------------------------
// Fluxos críticos (antigo e2e/critical-flows.spec.js)
// ----------------------------------------------------------------------------------------------

const sheetOf = (page, text) => page.locator("div.fixed").filter({ hasText: text }).last();

test("fluxo crítico: entrada pública leva a uma agenda autenticada que funciona", async ({ page }) => {
	const world = await own(createWorld());
	await world.addAppointment({ profissional_id: world.ownerProfissional.id, day_key: dayKey(0), client_name: "Cliente E2E", time_slot: "10:00", value: 50 });

	await page.goto("/");
	await page.getByRole("link", { name: "Entrar na conta" }).click();
	await expect(page).toHaveURL(/\/login$/);
	await page.locator('input[type="email"]').fill(world.owner.email);
	await page.locator('input[type="password"]').fill(world.owner.password);
	await page.locator("form").getByRole("button", { name: "Entrar", exact: true }).click();
	await expect(page).toHaveURL(/\/app$/);
	await expect(row(page, "Cliente E2E")).toBeVisible();
});

test("fluxo crítico: o convite de barbeiro ignora o clique repetido enquanto está pendente", async ({ page }) => {
	const world = await own(createWorld({ others: ["Samuel"] }));
	const [samuel] = world.profissionais;
	const email = `fx-${world.ctx.runId}-samuel@fixtures.invalid`;
	await sql("UPDATE profissionais SET email = $1 WHERE id = $2", [email, samuel.id]);
	// O servidor de e-mail demora, então o convite fica pendente tempo suficiente para o segundo clique.
	mailbox.state.delayMs = 500;
	const requests = recordRequests(page);

	await openWithSession(page, world.session, "/team");
	await expect(page.getByText(/Profissionais: .* · Atendimentos hoje: /)).toBeVisible();
	await page.getByLabel("Gerenciar equipe").first().click();
	const inviteButton = page.getByRole("button", { name: "Enviar convite" }).first();
	await inviteButton.scrollIntoViewIfNeeded();
	await inviteButton.dblclick();

	await expect(page.getByText(/Convite enviado e link pronto para copiar/)).toBeVisible();
	expect(requests.all().filter((r) => r.method === "POST" && r.path === `/profissionais/${samuel.id}/invite`)).toHaveLength(1);
	expect(emailsTo(mailbox, email)).toHaveLength(1);
	expect(await sql("SELECT 1 FROM convites_profissionais WHERE profissional_id = $1", [samuel.id])).toHaveLength(1);
});

test("fluxo crítico: arrastar marca fiado e depois confirma o pagamento com a forma padrão", async ({ page }) => {
	const world = await own(createWorld());
	const target = await world.addAppointment({ profissional_id: world.ownerProfissional.id, day_key: dayKey(0), client_name: "Cliente E2E", time_slot: "10:00", value: 50 });
	const requests = recordRequests(page);
	await openWithSession(page, world.session);
	await expect(row(page, "Cliente E2E")).toBeVisible();

	await swipe(page, row(page, "Cliente E2E"), -120);
	await expect(page.locator(".row-agenda.fiado")).toHaveCount(1);
	expect(requests.writes().map((r) => r.body.status)).toEqual(["fiado"]);

	await swipe(page, row(page, "Cliente E2E"), 120);
	const sheet = sheetOf(page, "Receber atendimento");
	await expect(sheet.getByText("Receber atendimento")).toBeVisible();
	await sheet.getByRole("button", { name: "Confirmar pagamento" }).click();
	await expect(sheet).toHaveCount(0);

	const writes = requests.writes();
	expect(writes.map((r) => r.body.status)).toEqual(["fiado", "paid"]);
	expect(writes[1].body.payment_method_id).toBe(world.methods.pix.id);
	// A tela confirma antes da API terminar de gravar: espera o efeito no servidor.
	await expect.poll(async () => (await world.api("GET", `/agendamentos?data=${dayKey(0)}`)).find((a) => a.id === target.id)).toMatchObject({ status: "paid", payment_method_id: world.methods.pix.id });
});
