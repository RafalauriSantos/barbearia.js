const t = require("tap");
const { assertLocalOnly, loadTestEnv } = require("./support/local-guard");
assertLocalOnly(loadTestEnv());

// O front end chama PUT, PATCH e DELETE. O navegador só envia esses métodos se o preflight
// (OPTIONS) os liberar. Este teste usa a aplicação real, sem mock.
t.test("preflight libera os métodos que o front end usa", async (t) => {
	const { buildApp } = require("../src/app");
	const app = await buildApp();
	const res = await app.inject({
		method: "OPTIONS",
		url: "/agendamentos/x",
		headers: {
			origin: "http://127.0.0.1:5173",
			"access-control-request-method": "PATCH",
			"access-control-request-headers": "authorization,content-type",
		},
	});
	const liberados = String(res.headers["access-control-allow-methods"] || "");
	for (const metodo of ["PUT", "PATCH", "DELETE"]) {
		t.ok(liberados.split(",").map((m) => m.trim()).includes(metodo), `${metodo} liberado no preflight (recebido: ${liberados})`);
	}
	await app.close();
});
