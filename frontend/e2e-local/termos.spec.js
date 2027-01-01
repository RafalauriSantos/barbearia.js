import { test, expect } from "@playwright/test";
import { createWorld, loginApi } from "./support/world.js";
import { openWithSession } from "./support/session.js";

// Termo configurado "Esteticista/Esteticistas": nenhuma tela mostra o vocabulário padrão de profissional.
// Precisa do back end com `termos` em PUT/GET /profile.
const SEM_TERMO_PADRAO = /Profissionais?\b|Barbeiros?\b/;

let world;
test.beforeEach(async () => {
	world = await createWorld({ others: ["Ana Silva"], withStaff: true });
	await world.api("PUT", "/profile", { termos: { profissional: { singular: "Esteticista", plural: "Esteticistas" } } });
});
test.afterEach(async () => {
	await world.cleanup();
});

test("Agenda, Equipe e Configurações usam o termo configurado", async ({ page }) => {
	await openWithSession(page, world.session);
	await expect(page.locator(".date-pill")).toBeVisible();
	await expect(page.locator("body")).not.toContainText(SEM_TERMO_PADRAO);

	await page.goto("/team");
	await expect(page.getByText(/Esteticistas: \d+/)).toBeVisible();
	await expect(page.locator("body")).not.toContainText(SEM_TERMO_PADRAO);

	// Dono: a seção de termos mostra o valor salvo. Os rótulos dos campos usam o nome padrão de propósito.
	await page.goto("/settings");
	await expect(page.getByLabel("Profissional (singular)")).toHaveValue("Esteticista");
	await expect(page.getByLabel("Profissional (plural)")).toHaveValue("Esteticistas");
});

test("profissional sem ser dono vê o cargo com o termo configurado", async ({ page }) => {
	const session = await loginApi(world.staff.user);
	await openWithSession(page, session, "/settings");
	await expect(page.getByText("Esteticista", { exact: true }).first()).toBeVisible();
	await expect(page.getByText("Termos do negócio")).toHaveCount(0);
	await expect(page.locator("body")).not.toContainText(SEM_TERMO_PADRAO);
});
