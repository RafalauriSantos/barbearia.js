// Servidor HTTP local (porta efêmera em 127.0.0.1) que faz o papel do endpoint da Brevo.
// Guarda cada POST recebido e responde como a Brevo: 201 com messageId, ou o status/modo pedido.
const http = require("node:http");

// mode: "ok" (201), "error" (status + JSON de erro) ou "hang" (nunca responde, para testar timeout).
// `port` fixa a porta (padrão: efêmera) e `state` pode ser alterado com o servidor no ar (mode, status, message, delayMs).
async function startFakeBrevo({ mode = "ok", status = 401, message = "bad key", port = 0, delayMs = 0 } = {}) {
	const state = { mode, status, message, delayMs };
	const requests = [];
	const sockets = new Set();
	const server = http.createServer((req, res) => {
		let raw = "";
		req.on("data", (d) => (raw += d));
		req.on("end", () => {
			requests.push({ method: req.method, path: req.url, headers: req.headers, body: raw ? JSON.parse(raw) : null });
			if (state.mode === "hang") return;
			const ok = state.mode === "ok";
			setTimeout(() => {
				res.writeHead(ok ? 201 : state.status, { "content-type": "application/json" });
				res.end(JSON.stringify(ok ? { messageId: `fake-${requests.length}` } : { message: state.message }));
			}, state.delayMs);
		});
	});
	server.on("connection", (s) => {
		sockets.add(s);
		s.on("close", () => sockets.delete(s));
	});
	await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
	return {
		state,
		requests,
		url: `http://127.0.0.1:${server.address().port}/v3/smtp/email`,
		close: () => new Promise((resolve) => {
			for (const s of sockets) s.destroy();
			server.close(resolve);
		}),
	};
}

module.exports = { startFakeBrevo };
