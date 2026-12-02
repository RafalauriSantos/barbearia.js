import { expect } from "@playwright/test";
import { openWithSession } from "./session.js";

const ZERO_WIDTH_SPACE = String.fromCharCode(0x200b);

// "R$ 40,00" com espaço (comum ou não separável) e o caractere de largura zero que o cabeçalho coloca antes do valor.
export function money(value) {
	const [int, cents] = value.toFixed(2).split(".");
	const withDots = int.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
	const space = `[\\s${ZERO_WIDTH_SPACE}]*`;
	return new RegExp(`R[$]${space}${withDots.replace(/[.]/g, "[.]")}[,]${cents}`);
}

export const row = (page, name) => page.getByRole("button", { name: new RegExp(`^${name}[.]`) });
export const received = (page) => page.locator(".stat-agenda.green");
export const toCollect = (page) => page.locator(".stat-agenda.amber");
export const rowNames = (page) => page.locator(".list-agenda .name-agenda").allTextContents();

export function longDate(offset = 0) {
	const date = new Date();
	date.setDate(date.getDate() + offset);
	const text = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long" }).format(date);
	return text.charAt(0).toUpperCase() + text.slice(1);
}

// Contexto novo (storage vazio) com a mesma configuração do projeto; devolve a página já na agenda.
export async function openAgendaAs(browser, testInfo, session) {
	const context = await browser.newContext(testInfo.project.use);
	const page = await context.newPage();
	await openWithSession(page, session);
	await expect(page.locator(".date-pill")).toBeVisible();
	return { context, page };
}
