const t = require("tap");
const { loadTestEnv, assertLocalOnly } = require("./support/local-guard");

loadTestEnv();
assertLocalOnly();

const fx = require("./support/fixtures");
const { sql, ownerWithShop, withFixtures } = require("./support/real-helpers");

t.setTimeout(120000);

function addPendingInvite(shopId, profissionalId, ownerId, runId) {
	return sql(
		`INSERT INTO convites_profissionais (negocio_id, profissional_id, email, token_hash, expira_em, criado_por_usuario_id)
		 VALUES ($1, $2, $3, $4, now() + interval '1 day', $5)`,
		[shopId, profissionalId, `fx-${runId}-invite@fixtures.invalid`, `hash-${runId}-${profissionalId}`, ownerId],
	);
}

const del = (app, headers, id) => app.inject({ method: "DELETE", url: `/profissionais/${id}`, headers });

t.test("DELETE /profissionais/:id tests", async (t) => {
	t.test("Deletes physically (hard delete) when profissional has no appointments", (t) =>
		withFixtures(t, async (ctx, app) => {
			const a = await ownerWithShop(ctx, app, "Dono A");
			const profissional = await fx.createProfissional(ctx, { shopId: a.shop.id, nome: "Profissional Teste" });
			await addPendingInvite(a.shop.id, profissional.id, a.owner.id, ctx.runId);

			const res = await del(app, a.headers, profissional.id);

			t.equal(res.statusCode, 200);
			const payload = JSON.parse(res.payload);
			t.equal(payload.success, true);
			t.equal(payload.mode, "hard");
			t.same(await sql("SELECT id FROM profissionais WHERE id = $1", [profissional.id]), [], "profissional apagado de verdade");
			t.same(await sql("SELECT id FROM convites_profissionais WHERE profissional_id = $1", [profissional.id]), [], "convites pendentes apagados");
		}),
	);

	t.test("Inactivates (soft delete) when profissional has appointments", (t) =>
		withFixtures(t, async (ctx, app) => {
			const a = await ownerWithShop(ctx, app, "Dono A");
			const profissional = await fx.createProfissional(ctx, { shopId: a.shop.id, nome: "Profissional Historico" });
			await addPendingInvite(a.shop.id, profissional.id, a.owner.id, ctx.runId);
			await sql(
				"INSERT INTO agendamentos (negocio_id, profissional_id, cliente_nome, data, hora) VALUES ($1, $2, 'Cliente', '2026-06-21', '10:00')",
				[a.shop.id, profissional.id],
			);

			const res = await del(app, a.headers, profissional.id);

			t.equal(res.statusCode, 200);
			const payload = JSON.parse(res.payload);
			t.equal(payload.success, true);
			t.equal(payload.mode, "soft");
			t.same(await sql("SELECT ativo FROM profissionais WHERE id = $1", [profissional.id]), [{ ativo: false }], "profissional inativado, não apagado");
			t.same(await sql("SELECT id FROM convites_profissionais WHERE profissional_id = $1", [profissional.id]), [], "convites pendentes apagados");
			t.equal((await sql("SELECT id FROM agendamentos WHERE profissional_id = $1", [profissional.id])).length, 1, "histórico preservado");
		}),
	);

	t.test("Fails with 400 when trying to delete the shop owner (dono)", (t) =>
		withFixtures(t, async (ctx, app) => {
			const a = await ownerWithShop(ctx, app, "Dono A");
			const [ownerProfissional] = await sql("SELECT id FROM profissionais WHERE negocio_id = $1 AND cargo = 'dono'", [a.shop.id]);

			const res = await del(app, a.headers, ownerProfissional.id);

			t.equal(res.statusCode, 400);
			t.equal(JSON.parse(res.payload).code, "CANNOT_DELETE_OWNER");
			t.equal((await sql("SELECT id FROM profissionais WHERE id = $1", [ownerProfissional.id])).length, 1, "dono segue existindo");
		}),
	);
});
