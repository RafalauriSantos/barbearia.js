const t = require("tap");
const { loadTestEnv, assertLocalOnly } = require("./support/local-guard");

loadTestEnv();
assertLocalOnly();

const { sql, ownerWithShop, withFixtures } = require("./support/real-helpers");

t.setTimeout(120000);

const invalidBody = { client_name: "Cliente", day_key: "2026-02-30", time_slot: "10:00" };

t.test("invalid appointment is rejected before loading the user", (t) =>
	withFixtures(t, async () => {
		const controller = require("../src/controllers/appointmentsController");
		const ghost = { user: { userId: "00000000-0000-4000-8000-000000000000" } };

		// Usuário inexistente: se o controller carregasse o usuário antes de validar, o erro seria 401 (UNAUTHORIZED).
		await t.rejects(controller.create({ ...ghost, body: invalidBody }, {}), { name: "ZodError" });
		await t.rejects(
			controller.create({ ...ghost, body: { ...invalidBody, day_key: "2026-02-27" } }, {}),
			{ code: "UNAUTHORIZED" },
			"controle: corpo válido chega a carregar o usuário",
		);
	}),
);

t.test("invalid appointment over HTTP returns 400 and creates nothing", (t) =>
	withFixtures(t, async (ctx, app) => {
		const a = await ownerWithShop(ctx, app, "Dono A");
		const res = await app.inject({ method: "POST", url: "/agendamentos", headers: a.headers, payload: invalidBody });
		t.equal(res.statusCode, 400);
		t.equal(JSON.parse(res.payload).code, "VALIDATION_ERROR");
		t.equal((await sql("SELECT count(*)::int AS n FROM agendamentos WHERE barbearia_id = $1", [a.shop.id]))[0].n, 0);
	}),
);
