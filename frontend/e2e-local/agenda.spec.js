import { test, expect } from "@playwright/test";
import { createLonelyUser, createWorld, dayKey, loginApi } from "./support/world.js";
import { recordRequests } from "./support/requests.js";
import { androidTap, swipe } from "./support/gestures.js";
import { longDate, money, openAgendaAs, received, row, rowNames, toCollect } from "./support/agenda.js";
import { openWithSession } from "./support/session.js";

// Suíte real: navegador, front end, back end e Supabase locais. Sem mock e sem pular teste.
// Cada teste cria o seu próprio usuário, barbearia e dados (identificadores únicos) e apaga tudo no fim.

const today = () => dayKey(0);

let owned = [];
test.beforeEach(() => {
	owned = [];
});
test.afterEach(async () => {
	for (const item of owned) await item.cleanup();
});
async function newWorld(options) {
	const world = await createWorld(options);
	owned.push(world);
	return world;
}

// Guarda, junto do resultado do teste, o método, o caminho e o corpo dos pedidos reais à API.
async function attachRequests(testInfo, requests) {
	const shapes = requests.all().map((r) => `${requests.shape(r)}${r.method === "GET" ? r.query.replace(/\d{4}-\d{2}-\d{2}/g, "<data>").replace(/[0-9a-f-]{36}/g, "<id>") : ""}`);
	await testInfo.attach("pedidos-a-api", { body: shapes.join("\n"), contentType: "text/plain" });
}

async function seedDay(world) {
	const { methods, ownerProfissional } = world;
	const base = { profissional_id: ownerProfissional.id, day_key: today() };
	await world.addAppointment({ ...base, client_name: "Paulo Pago", time_slot: "09:00", value: 40, status: "paid", payment_method_id: methods.pix.id, payment_date: today() });
	await world.addAppointment({ ...base, client_name: "Marcos Fiado", time_slot: "10:00", value: 30, status: "fiado", prazo_date: dayKey(7) });
	await world.addAppointment({ ...base, client_name: "Joao Pendente", time_slot: "11:00", value: 50 });
}

const sheetOf = (page, text) => page.locator("div.fixed").filter({ hasText: text }).last();

test("1. abre na agenda do dia de hoje, com o caixa do dia", async ({ page }, testInfo) => {
	const world = await newWorld();
	await seedDay(world);
	const requests = recordRequests(page);

	await page.goto("/login");
	await page.locator('input[type="email"]').fill(world.owner.email);
	await page.locator('input[type="password"]').fill(world.owner.password);
	await page.locator("form").getByRole("button", { name: "Entrar" }).click();
	await expect(page).toHaveURL(/\/app/);

	await expect(page.locator(".profile-name")).toHaveText(`Dono ${world.ctx.runId}`);
	await expect(page.locator("header .sr-only")).toHaveText("sua agenda");
	await expect(page.locator(".profile-shop")).toHaveText(`Barbearia ${world.ctx.runId}`);
	await expect(page.locator(".date-pill")).toContainText(longDate(0));
	await expect(page.locator(".today-tag")).toHaveText("hoje");
	await expect(received(page)).toContainText(money(40));
	await expect(toCollect(page)).toContainText(money(30));
	await expect(page.locator(".section-head .title")).toContainText("3 clientes");
	await expect.poll(() => rowNames(page)).toEqual(["Paulo Pago", "Marcos Fiado", "Joao Pendente"]);
	await expect(page.locator(".row-agenda.confirmado")).toHaveCount(1);
	await expect(page.locator(".row-agenda.fiado")).toHaveCount(1);
	await expect(page.locator(".row-agenda.pending")).toHaveCount(1);

	// Abre na agenda do próprio barbeiro: a lista é pedida filtrada por ele e nada é gravado.
	const own = requests.gets("/agendamentos").find((r) => r.query.includes(`data=${today()}`));
	expect(own.query).toContain(`profissional_id=${world.ownerProfissional.id}`);
	expect(requests.writes()).toEqual([]);
	await attachRequests(testInfo, requests);
});

test("2. dia anterior e próximo mudam a lista e a data; voltar mostra hoje", async ({ page }, testInfo) => {
	const world = await newWorld();
	await seedDay(world);
	const base = { profissional_id: world.ownerProfissional.id };
	await world.addAppointment({ ...base, client_name: "Ontem Pago", day_key: dayKey(-1), time_slot: "14:00", value: 20, status: "paid", payment_method_id: world.methods.pix.id, payment_date: dayKey(-1) });
	await world.addAppointment({ ...base, client_name: "Amanha Um", day_key: dayKey(1), time_slot: "15:00", value: 20 });
	await world.addAppointment({ ...base, client_name: "Amanha Dois", day_key: dayKey(1), time_slot: "16:00", value: 25 });
	const requests = recordRequests(page);
	await openWithSession(page, world.session);
	await expect.poll(() => rowNames(page)).toEqual(["Paulo Pago", "Marcos Fiado", "Joao Pendente"]);

	await page.getByRole("button", { name: "Dia anterior" }).click();
	await expect(page.locator(".date-pill")).toContainText(longDate(-1));
	await expect(page.locator(".today-tag")).toHaveCount(0);
	await expect.poll(() => rowNames(page)).toEqual(["Ontem Pago"]);
	await expect(received(page)).toContainText(money(20));
	await expect(toCollect(page)).toContainText(money(0));

	await page.getByRole("button", { name: "Próximo dia" }).click();
	await expect(page.locator(".today-tag")).toHaveText("hoje");
	await expect(page.locator(".date-pill")).toContainText(longDate(0));
	await expect.poll(() => rowNames(page)).toEqual(["Paulo Pago", "Marcos Fiado", "Joao Pendente"]);
	await expect(received(page)).toContainText(money(40));

	await page.getByRole("button", { name: "Próximo dia" }).click();
	await expect(page.locator(".date-pill")).toContainText(longDate(1));
	await expect(page.locator(".today-tag")).toHaveCount(0);
	await expect.poll(() => rowNames(page)).toEqual(["Amanha Um", "Amanha Dois"]);
	await expect(received(page)).toContainText(money(0));

	await page.getByRole("button", { name: "Dia anterior" }).click();
	await expect(page.locator(".today-tag")).toHaveText("hoje");
	await expect.poll(() => rowNames(page)).toEqual(["Paulo Pago", "Marcos Fiado", "Joao Pendente"]);

	const queries = requests.gets("/agendamentos").map((r) => r.query);
	expect(queries.some((q) => q.includes(`data=${dayKey(-1)}`))).toBe(true);
	expect(queries.some((q) => q.includes(`data=${dayKey(1)}`))).toBe(true);
	expect(requests.writes()).toEqual([]);
	await attachRequests(testInfo, requests);
});

test("3. admin vê só os outros barbeiros; não admin e admin sozinho não veem a fileira", async ({ page, browser }, testInfo) => {
	const world = await newWorld({ others: ["Ana Silva", "Bruno Costa"], withStaff: true });
	const [ana, bruno] = world.profissionais;
	await seedDay(world);
	await world.addAppointment({ profissional_id: ana.id, client_name: "Ana Cliente", day_key: today(), time_slot: "08:00", value: 100, status: "paid", payment_method_id: world.methods.dinheiro.id, payment_date: today() });
	const requests = recordRequests(page);
	await openWithSession(page, world.session);
	const header = page.locator("header");
	await expect.poll(() => rowNames(page)).toEqual(["Paulo Pago", "Marcos Fiado", "Joao Pendente"]);

	// Fileira: os outros barbeiros (nunca o próprio) e, sem outra agenda ativa, sem "minha agenda".
	await expect(header.getByRole("button", { name: "Ana Silva" })).toBeVisible();
	await expect(header.getByRole("button", { name: "Bruno Costa" })).toBeVisible();
	await expect(header.getByRole("button", { name: `Dono ${world.ctx.runId}` })).toHaveCount(0);
	await expect(header.getByRole("button", { name: "minha agenda" })).toHaveCount(0);

	await header.getByRole("button", { name: "Ana Silva" }).click();
	await expect(page.locator(".profile-name")).toHaveText("Ana Silva");
	await expect(header.locator(".sr-only")).toHaveText("agenda de Ana Silva");
	await expect.poll(() => rowNames(page)).toEqual(["Ana Cliente"]);
	await expect(received(page)).toContainText(money(100));
	await expect(toCollect(page)).toContainText(money(0));
	await expect(header.getByRole("button", { name: "minha agenda" })).toBeVisible();

	await header.getByRole("button", { name: "Bruno Costa" }).click();
	await expect(header.locator(".sr-only")).toHaveText("agenda de Bruno Costa");
	await expect(page.getByText("Nenhum cliente agendado")).toBeVisible();

	await header.getByRole("button", { name: "minha agenda" }).click();
	await expect(page.locator(".profile-name")).toHaveText(`Dono ${world.ctx.runId}`);
	await expect(header.locator(".sr-only")).toHaveText("sua agenda");
	await expect.poll(() => rowNames(page)).toEqual(["Paulo Pago", "Marcos Fiado", "Joao Pendente"]);
	await expect(header.getByRole("button", { name: "minha agenda" })).toHaveCount(0);

	const filters = requests.gets("/agendamentos").map((r) => r.query);
	expect(filters.some((q) => q.includes(`profissional_id=${ana.id}`))).toBe(true);
	expect(filters.some((q) => q.includes(`profissional_id=${bruno.id}`))).toBe(true);
	expect(requests.writes()).toEqual([]);
	await attachRequests(testInfo, requests);

	// Usuário não admin (barbeiro com login): sem fileira de barbeiros.
	const staffSession = await loginApi(world.staff.user);
	const staff = await openAgendaAs(browser, testInfo, staffSession);
	await expect(staff.page.locator(".section-head")).toBeVisible();
	await expect(staff.page.locator("header").getByRole("button", { name: "Ana Silva" })).toHaveCount(0);
	await expect(staff.page.locator("header").getByRole("button", { name: "minha agenda" })).toHaveCount(0);
	await expect(staff.page.locator("header .no-scrollbar")).toHaveCount(0);
	await expect(staff.page.locator("header .sr-only")).toHaveText("sua agenda");
	await staff.context.close();

	// Admin sem outros barbeiros: a fileira some.
	const solo = await newWorld({ others: [] });
	const soloAdmin = await openAgendaAs(browser, testInfo, solo.session);
	await expect(soloAdmin.page.locator(".section-head")).toBeVisible();
	await expect(soloAdmin.page.locator("header .no-scrollbar")).toHaveCount(0);
	await soloAdmin.context.close();
});

test("4. arrastar para a direita abre a folha de recebimento e confirma o pagamento", async ({ page }, testInfo) => {
	const world = await newWorld();
	const base = { profissional_id: world.ownerProfissional.id, day_key: today() };
	const target = await world.addAppointment({ ...base, client_name: "Cartao Cliente", time_slot: "12:00", value: 100 });
	await world.addAppointment({ ...base, client_name: "Dinheiro Pago", time_slot: "13:00", value: 60, status: "paid", payment_method_id: world.methods.dinheiro.id, payment_date: today() });
	const requests = recordRequests(page);
	await openWithSession(page, world.session);
	await expect.poll(() => rowNames(page)).toEqual(["Cartao Cliente", "Dinheiro Pago"]);
	await expect(received(page)).toContainText(money(60));

	await swipe(page, row(page, "Cartao Cliente"), 120);
	const sheet = sheetOf(page, "Receber atendimento");
	await expect(sheet.getByText("Receber atendimento")).toBeVisible();
	await expect(sheet.locator("h2")).toHaveText("Cartao Cliente");
	const methods = sheet.getByRole("button", { name: "% taxa" });
	await expect(methods).toHaveCount(5);
	await expect(methods.nth(0)).toContainText("Pix");
	// Sem forma gravada, o padrão é o Pix.
	await expect(methods.nth(0)).toHaveClass(/border-paid[/]50/);
	await expect(methods.nth(3)).not.toHaveClass(/border-paid[/]50/);
	// Número ímpar de formas: só a última ocupa a linha inteira.
	for (const index of [0, 1, 2, 3]) await expect(methods.nth(index)).not.toHaveClass(/col-span-2/);
	await expect(methods.nth(4)).toHaveClass(/col-span-2/);
	await expect(sheet.getByRole("button", { name: "Fiado" })).toHaveCount(0);
	await expect(sheet.locator('input[type="date"]')).toHaveValue(today());

	await methods.nth(3).click();
	await expect(methods.nth(3)).toContainText("Cartao de credito");
	await expect(methods.nth(3)).toContainText("3.50% taxa");
	await expect(methods.nth(3)).toHaveClass(/border-paid[/]50/);
	const cell = (label) => sheet.getByText(label, { exact: true }).locator("xpath=following-sibling::p");
	await expect(cell("Bruto")).toContainText(money(100));
	await expect(cell("Taxa")).toContainText(money(3.5));
	await expect(cell("Líquido")).toContainText(money(96.5));

	await sheet.getByRole("button", { name: "Confirmar pagamento" }).click();
	await expect(sheet).toHaveCount(0);
	await expect(page.locator(".row-agenda.confirmado")).toHaveCount(2);
	await expect(received(page)).toContainText(money(160));

	expect(requests.writes()).toHaveLength(1);
	expect(requests.writes()[0].method).toBe("PATCH");
	expect(requests.writes()[0].body).toEqual({ status: "paid", payment_method_id: world.methods.cartao_credito.id, payment_date: today(), prazo_date: null });
	expect(requests.writes()[0].path).toBe(`/agendamentos/${target.id}`);

	// Atendimento já pago: a forma gravada vem marcada; fechar não grava nada.
	await swipe(page, row(page, "Dinheiro Pago"), 120);
	const second = sheetOf(page, "Receber atendimento");
	await expect(second.getByRole("button", { name: "% taxa" }).nth(1)).toContainText("Dinheiro");
	await expect(second.getByRole("button", { name: "% taxa" }).nth(1)).toHaveClass(/border-paid[/]50/);
	await expect(second.getByRole("button", { name: "% taxa" }).nth(0)).not.toHaveClass(/border-paid[/]50/);
	await second.getByRole("button", { name: "×" }).click();
	await expect(second).toHaveCount(0);
	expect(requests.writes()).toHaveLength(1);
	await attachRequests(testInfo, requests);
});

test("5. arrastar para a esquerda marca fiado; se a API falha, reverte e oferece tentar de novo", async ({ page }, testInfo) => {
	const world = await newWorld();
	const base = { profissional_id: world.ownerProfissional.id, day_key: today() };
	const ok = await world.addAppointment({ ...base, client_name: "Fiado Alvo", time_slot: "10:00", value: 70 });
	const fail = await world.addAppointment({ ...base, client_name: "Falha Alvo", time_slot: "11:00", value: 45 });
	const requests = recordRequests(page);
	await openWithSession(page, world.session);
	await expect.poll(() => rowNames(page)).toEqual(["Fiado Alvo", "Falha Alvo"]);
	await expect(toCollect(page)).toContainText(money(0));

	await swipe(page, row(page, "Fiado Alvo"), -120);
	await expect(page.locator(".row-agenda.fiado")).toHaveCount(1);
	await expect(toCollect(page)).toContainText(money(70));
	expect(requests.writes()).toHaveLength(1);
	expect(requests.writes()[0].method).toBe("PATCH");
	expect(requests.writes()[0].path).toBe(`/agendamentos/${ok.id}`);
	expect(requests.writes()[0].body).toEqual({ status: "fiado", prazo_date: null });

	// Falha real: o atendimento some do banco por trás da tela e o pedido de gravação recebe erro da API.
	await world.api("DELETE", `/agendamentos/${fail.id}`);
	await swipe(page, row(page, "Falha Alvo"), -120);
	const notice = page.getByText("Tentar novamente");
	await expect(notice).toBeVisible();
	await expect(page.getByText("Erro", { exact: true })).toBeVisible();
	await expect(page.locator(".row-agenda.fiado")).toHaveCount(1);
	await expect(page.locator(".row-agenda.pending")).toHaveCount(1);
	await expect(toCollect(page)).toContainText(money(70));
	expect(requests.writes().map((r) => `${r.method} ${r.path}`)).toEqual([`PATCH /agendamentos/${ok.id}`, `PATCH /agendamentos/${fail.id}`]);
	expect(requests.writes()[1].body).toEqual({ status: "fiado", prazo_date: null });

	await notice.click();
	await expect.poll(() => rowNames(page)).toEqual(["Fiado Alvo"]);
	await expect(page.getByText("Tentar novamente")).toHaveCount(0);
	await attachRequests(testInfo, requests);
});

test("6. toque simples (sequência do Android) expande a linha e abre os itens sem fechar sozinho", async ({ page }, testInfo) => {
	const world = await newWorld();
	await world.addAppointment({ profissional_id: world.ownerProfissional.id, day_key: today(), client_name: "Toque Cliente", time_slot: "12:00", value: 35 });
	const requests = recordRequests(page);
	await openWithSession(page, world.session);
	const line = row(page, "Toque Cliente");
	await expect(line).toBeVisible();
	await expect(line).toHaveAttribute("aria-expanded", "false");

	await androidTap(line);

	await expect(line).toHaveAttribute("aria-expanded", "true");
	await expect(page.getByRole("button", { name: "Salvar itens" })).toBeVisible();
	await expect(page.getByText("Itens do atendimento")).toBeVisible();
	// Não fecha sozinho: depois dos eventos de compatibilidade e de um tempo, continua aberto.
	await page.waitForTimeout(1200);
	await expect(line).toHaveAttribute("aria-expanded", "true");
	await expect(page.getByRole("button", { name: "Salvar itens" })).toBeVisible();
	await expect(page.getByText("Editar atendimento")).toHaveCount(0);
	expect(requests.writes()).toEqual([]);
	await attachRequests(testInfo, requests);
});

test("7. painel de itens: adiciona, muda quantidade, remove, usa o total, salva e remove o atendimento", async ({ page }, testInfo) => {
	const world = await newWorld();
	await world.addService("Corte", 40);
	await world.addService("Barba", 30);
	await world.addProduct("Pomada", 25);
	const base = { profissional_id: world.ownerProfissional.id, day_key: today() };
	const auto = await world.addAppointment({ ...base, client_name: "Itens Cliente", time_slot: "13:00" });
	const manual = await world.addAppointment({ ...base, client_name: "Valor Manual", time_slot: "14:00", value: 50 });
	const requests = recordRequests(page);
	await openWithSession(page, world.session);
	await expect.poll(() => rowNames(page)).toEqual(["Itens Cliente", "Valor Manual"]);

	await androidTap(row(page, "Itens Cliente"));
	const sheet = sheetOf(page, "Itens do atendimento");
	await expect(sheet.getByText("Sem itens adicionados.")).toBeVisible();
	await expect(sheet.getByText("Total itens:")).toContainText(money(0));
	const item = (name) => sheet.locator("div.bg-background-deep").filter({ hasText: name });
	const total = (value) => expect(sheet.getByText("Total itens:")).toContainText(money(value));

	await sheet.getByRole("button", { name: /^Corte · / }).click();
	await expect(item("Corte").locator('input[type="number"]')).toHaveValue("1");
	await total(40);
	await sheet.getByRole("button", { name: /^Pomada · / }).click();
	await total(65);
	await sheet.getByRole("button", { name: /^Corte · / }).click();
	await expect(item("Corte").locator('input[type="number"]')).toHaveValue("2");
	await total(105);
	await item("Pomada").locator('input[type="number"]').fill("2");
	await total(130);
	await item("Pomada").getByRole("button", { name: "remover" }).click();
	await expect(item("Pomada")).toHaveCount(0);
	await total(80);
	await sheet.getByRole("button", { name: /^Pomada · / }).click();
	await total(105);

	await sheet.getByRole("button", { name: "Usar total dos itens" }).click();
	await sheet.getByRole("button", { name: "Salvar itens" }).click();
	await expect.poll(() => requests.writes().length).toBe(1);
	await expect(sheet.getByRole("button", { name: "Salvar itens" })).toBeEnabled();
	const save = requests.writes()[0];
	expect(save.method).toBe("PATCH");
	expect(save.path).toBe(`/agendamentos/${auto.id}`);
	expect(save.body.value).toBe(105);
	expect(save.body.services).toEqual([expect.objectContaining({ name: "Corte", price: 40, quantity: 2 })]);
	expect(save.body.products).toEqual([expect.objectContaining({ name: "Pomada", price: 25, quantity: 1 })]);

	// O valor persiste depois de recarregar a página.
	await page.reload();
	await expect(row(page, "Itens Cliente").locator(".price-agenda")).toContainText(money(105));
	await expect(row(page, "Itens Cliente").locator(".services-agenda")).toHaveText("Corte, Pomada");

	// Valor digitado antes (não automático) é mantido ao salvar; "usar total dos itens" troca pelo total.
	await androidTap(row(page, "Valor Manual"));
	const manualSheet = sheetOf(page, "Itens do atendimento");
	await manualSheet.getByRole("button", { name: /^Corte · / }).click();
	await manualSheet.getByRole("button", { name: "Salvar itens" }).click();
	await expect.poll(() => requests.writes().length).toBe(2);
	await expect(manualSheet.getByRole("button", { name: "Salvar itens" })).toBeEnabled();
	expect(requests.writes()[1].path).toBe(`/agendamentos/${manual.id}`);
	expect(requests.writes()[1].body.value).toBe(50);
	await manualSheet.getByRole("button", { name: "Usar total dos itens" }).click();
	await manualSheet.getByRole("button", { name: "Salvar itens" }).click();
	await expect.poll(() => requests.writes().length).toBe(3);
	await expect(manualSheet.getByRole("button", { name: "Salvar itens" })).toBeEnabled();
	expect(requests.writes()[2].body.value).toBe(40);

	// Remover atendimento: cancelar a confirmação não apaga; confirmar apaga.
	const messages = [];
	page.once("dialog", (dialog) => {
		messages.push(dialog.message());
		dialog.dismiss();
	});
	await manualSheet.getByRole("button", { name: "Remover", exact: true }).click();
	await expect.poll(() => messages.length).toBe(1);
	expect(requests.writes()).toHaveLength(3);
	await expect(manualSheet).toBeVisible();
	page.once("dialog", (dialog) => {
		messages.push(dialog.message());
		dialog.accept();
	});
	await manualSheet.getByRole("button", { name: "Remover", exact: true }).click();
	await expect.poll(() => rowNames(page)).toEqual(["Itens Cliente"]);
	expect(messages).toEqual(["Remover este cliente da agenda?", "Remover este cliente da agenda?"]);
	const removal = requests.writes()[3];
	expect(`${removal.method} ${removal.path}`).toBe(`DELETE /agendamentos/${manual.id}`);
	await attachRequests(testInfo, requests);
});

test("8. + Cliente cria na ordem do horário; admin sem agenda é avisado; abre os detalhes", async ({ page, browser }, testInfo) => {
	const world = await newWorld();
	const base = { profissional_id: world.ownerProfissional.id, day_key: today() };
	await world.addAppointment({ ...base, client_name: "Cedo Cliente", time_slot: "09:00", value: 20 });
	const late = await world.addAppointment({ ...base, client_name: "Tarde Cliente", time_slot: "11:00", value: 30 });
	const requests = recordRequests(page);
	await openWithSession(page, world.session);
	await expect.poll(() => rowNames(page)).toEqual(["Cedo Cliente", "Tarde Cliente"]);

	await page.getByRole("button", { name: "+ Cliente", exact: true }).click();
	await expect(page.getByText("Novo atendimento")).toBeVisible();
	await page.getByPlaceholder("Nome do cliente").fill("Novo Cliente");
	await page.locator('input[type="time"]').fill("10:00");
	await page.locator("form").getByRole("button", { name: "Confirmar" }).click();
	await expect(page.getByText("Novo atendimento")).toHaveCount(0);
	await expect.poll(() => rowNames(page)).toEqual(["Cedo Cliente", "Novo Cliente", "Tarde Cliente"]);
	await expect(page.locator(".list-agenda .time-chip")).toHaveText(["09:00", "10:00", "11:00"]);
	const created = requests.writes();
	expect(created).toHaveLength(1);
	expect(`${created[0].method} ${created[0].path}`).toBe("POST /agendamentos");
	expect(created[0].body).toEqual(expect.objectContaining({
		client_name: "Novo Cliente",
		time_slot: "10:00",
		day_key: today(),
		profissional_id: world.ownerProfissional.id,
		status: "normal",
		services: [],
		products: [],
		prazo_date: null,
	}));

	// Detalhes de um atendimento existente.
	await androidTap(row(page, "Tarde Cliente"));
	await sheetOf(page, "Itens do atendimento").getByRole("button", { name: "Ver detalhes" }).click();
	await expect(page.getByText("Editar atendimento")).toBeVisible();
	await expect(page.getByPlaceholder("Nome do cliente")).toHaveValue("Tarde Cliente");
	await expect(page.locator('input[type="time"]')).toHaveValue("11:00");
	await page.keyboard.press("Escape");
	await expect(page.getByText("Editar atendimento")).toHaveCount(0);
	expect(requests.writes()).toHaveLength(1);
	expect(late.id).toBeTruthy();
	await attachRequests(testInfo, requests);

	// Admin sem agenda escolhida (sem barbearia nem vínculo com barbeiro).
	const lonely = await createLonelyUser();
	owned.push(lonely);
	const alone = await browser.newContext(testInfo.project.use);
	const lonelyPage = await alone.newPage();
	const lonelyRequests = recordRequests(lonelyPage);
	await openWithSession(lonelyPage, lonely.session);
	await expect(lonelyPage.locator(".section-head")).toBeVisible();
	await lonelyPage.getByRole("button", { name: "+ Cliente", exact: true }).click();
	await expect(lonelyPage.getByText("Selecione uma agenda antes de adicionar cliente.")).toBeVisible();
	await expect(lonelyPage.getByText("Novo atendimento")).toHaveCount(0);
	expect(lonelyRequests.writes()).toEqual([]);
	await alone.close();
});

test("9. recarregar mostra a agenda do cache e depois a atualizada; trocar de usuário não vaza dados", async ({ page }, testInfo) => {
	const world = await newWorld();
	await seedDay(world);
	const other = await newWorld({ others: [] });
	await other.addAppointment({ profissional_id: other.ownerProfissional.id, day_key: today(), client_name: "Outro Usuario", time_slot: "09:30", value: 10 });
	const requests = recordRequests(page);
	// Só observa o DOM: anota se a tela vazia apareceu e a primeira lista pintada.
	await page.addInitScript(() => {
		window.__observado = { vazio: false, primeiraLista: null };
		const olhar = () => {
			if (document.body && document.body.innerText.includes("Nenhum cliente agendado")) window.__observado.vazio = true;
			if (window.__observado.primeiraLista === null) {
				const nomes = Array.from(document.querySelectorAll(".list-agenda .name-agenda")).map((el) => el.textContent);
				if (nomes.length > 0) window.__observado.primeiraLista = nomes;
			}
		};
		new MutationObserver(olhar).observe(document, { childList: true, subtree: true, characterData: true });
	});
	await openWithSession(page, world.session);
	await expect.poll(() => rowNames(page)).toEqual(["Paulo Pago", "Marcos Fiado", "Joao Pendente"]);

	// Muda no servidor por trás da tela e recarrega a página. Comportamento de hoje: a primeira pintura e a primeira
	// carga usam o cache salvo (sem tela vazia e sem novo pedido da lista); o dado novo só entra numa carga forçada.
	await world.addAppointment({ profissional_id: world.ownerProfissional.id, day_key: today(), client_name: "Chegou Depois", time_slot: "15:00", value: 15 });
	const before = requests.gets("/agendamentos").length;
	await page.reload();
	await expect.poll(() => rowNames(page)).toEqual(["Paulo Pago", "Marcos Fiado", "Joao Pendente"]);
	await expect(page.locator(".date-pill")).toContainText(longDate(0));
	const observed = await page.evaluate(() => window.__observado);
	expect(observed.vazio).toBe(false);
	expect(observed.primeiraLista).toEqual(["Paulo Pago", "Marcos Fiado", "Joao Pendente"]);
	expect(requests.gets("/agendamentos")).toHaveLength(before);

	// Trocar de dia e voltar força a recarga: aí o dado novo aparece.
	await page.getByRole("button", { name: "Dia anterior" }).click();
	await page.getByRole("button", { name: "Próximo dia" }).click();
	await expect.poll(() => rowNames(page)).toEqual(["Paulo Pago", "Marcos Fiado", "Joao Pendente", "Chegou Depois"]);
	expect(requests.gets("/agendamentos").length).toBeGreaterThan(before);
	await attachRequests(testInfo, requests);

	// Troca de usuário pela tela: sai, entra com outro e não vê nada do primeiro.
	await page.goto("/settings");
	await page.getByRole("button", { name: "Sair da conta" }).click();
	await expect(page).toHaveURL(/\/login/);
	await page.locator('input[type="email"]').fill(other.owner.email);
	await page.locator('input[type="password"]').fill(other.owner.password);
	await page.locator("form").getByRole("button", { name: "Entrar" }).click();
	// Hoje o login volta para a tela de onde o usuário saiu (aqui, configurações); o botão Voltar leva à agenda.
	await expect(page).toHaveURL(/\/settings/);
	await page.getByRole("button", { name: "Voltar" }).click();
	await expect(page).toHaveURL(/\/app/);
	await expect.poll(() => rowNames(page)).toEqual(["Outro Usuario"]);
	await expect(page.locator(".profile-name")).toHaveText(`Dono ${other.ctx.runId}`);
	await expect(page.getByText("Paulo Pago")).toHaveCount(0);
	const stored = await page.evaluate(() => JSON.stringify(window.localStorage));
	expect(stored).not.toContain("Paulo Pago");
	expect(stored).not.toContain("Chegou Depois");
});

test("10. catálogo e formas de pagamento só são pedidos depois da agenda carregar", async ({ page }, testInfo) => {
	const world = await newWorld();
	await world.addService("Corte", 40);
	await world.addProduct("Pomada", 25);
	await seedDay(world);
	const requests = recordRequests(page);
	await openWithSession(page, world.session);
	await expect.poll(() => rowNames(page)).toEqual(["Paulo Pago", "Marcos Fiado", "Joao Pendente"]);
	await expect.poll(() => ["/services", "/products", "/payment-methods"].every((p) => requests.gets(p).length > 0)).toBe(true);

	const list = requests.gets("/agendamentos")[0];
	const expenses = requests.gets("/expenses")[0];
	const agendaReadyAt = Math.max(list.endedAt, expenses.endedAt);
	for (const path of ["/services", "/products", "/payment-methods"]) {
		expect(requests.gets(path)[0].startedAt, `${path} saiu antes da agenda carregar`).toBeGreaterThanOrEqual(agendaReadyAt);
	}
	expect(requests.writes()).toEqual([]);
	await attachRequests(testInfo, requests);
});
