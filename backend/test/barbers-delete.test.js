const t = require("tap");
const { loadTestEnv, assertLocalOnly } = require("./support/local-guard");

loadTestEnv();
assertLocalOnly();

const fx = require("./support/fixtures");
const { sql, ownerWithShop, withFixtures } = require("./support/real-helpers");

t.setTimeout(120000);

function addPendingInvite(shopId, barberId, ownerId, runId) {
	return sql(
		`INSERT INTO convites_barbeiros (barbearia_id, barbeiro_id, email, token_hash, expira_em, criado_por_usuario_id)
		 VALUES ($1, $2, $3, $4, now() + interval '1 day', $5)`,
		[shopId, barberId, `fx-${runId}-invite@fixtures.invalid`, `hash-${runId}-${barberId}`, ownerId],
	);
}

const del = (app, headers, id) => app.inject({ method: "DELETE", url: `/barbers/${id}`, headers });

t.test("DELETE /barbers/:id tests", async (t) => {
	t.test("Deletes physically (hard delete) when barber has no appointments", (t) =>
		withFixtures(t, async (ctx, app) => {
			const a = await ownerWithShop(ctx, app, "Dono A");
			const barber = await fx.createBarber(ctx, { shopId: a.shop.id, nome: "Barbeiro Teste" });
			await addPendingInvite(a.shop.id, barber.id, a.owner.id, ctx.runId);

			const res = await del(app, a.headers, barber.id);

			t.equal(res.statusCode, 200);
			const payload = JSON.parse(res.payload);
			t.equal(payload.success, true);
			t.equal(payload.mode, "hard");
			t.same(await sql("SELECT id FROM barbeiros WHERE id = $1", [barber.id]), [], "barbeiro apagado de verdade");
			t.same(await sql("SELECT id FROM convites_barbeiros WHERE barbeiro_id = $1", [barber.id]), [], "convites pendentes apagados");
		}),
	);

	t.test("Inactivates (soft delete) when barber has appointments", (t) =>
		withFixtures(t, async (ctx, app) => {
			const a = await ownerWithShop(ctx, app, "Dono A");
			const barber = await fx.createBarber(ctx, { shopId: a.shop.id, nome: "Barbeiro Historico" });
			await addPendingInvite(a.shop.id, barber.id, a.owner.id, ctx.runId);
			await sql(
				"INSERT INTO agendamentos (barbearia_id, barbeiro_id, cliente_nome, data, hora) VALUES ($1, $2, 'Cliente', '2026-06-21', '10:00')",
				[a.shop.id, barber.id],
			);

			const res = await del(app, a.headers, barber.id);

			t.equal(res.statusCode, 200);
			const payload = JSON.parse(res.payload);
			t.equal(payload.success, true);
			t.equal(payload.mode, "soft");
			t.same(await sql("SELECT ativo FROM barbeiros WHERE id = $1", [barber.id]), [{ ativo: false }], "barbeiro inativado, não apagado");
			t.same(await sql("SELECT id FROM convites_barbeiros WHERE barbeiro_id = $1", [barber.id]), [], "convites pendentes apagados");
			t.equal((await sql("SELECT id FROM agendamentos WHERE barbeiro_id = $1", [barber.id])).length, 1, "histórico preservado");
		}),
	);

	t.test("Fails with 400 when trying to delete the shop owner (dono)", (t) =>
		withFixtures(t, async (ctx, app) => {
			const a = await ownerWithShop(ctx, app, "Dono A");
			const [ownerBarber] = await sql("SELECT id FROM barbeiros WHERE barbearia_id = $1 AND cargo = 'dono'", [a.shop.id]);

			const res = await del(app, a.headers, ownerBarber.id);

			t.equal(res.statusCode, 400);
			t.equal(JSON.parse(res.payload).code, "CANNOT_DELETE_OWNER");
			t.equal((await sql("SELECT id FROM barbeiros WHERE id = $1", [ownerBarber.id])).length, 1, "dono segue existindo");
		}),
	);
});
