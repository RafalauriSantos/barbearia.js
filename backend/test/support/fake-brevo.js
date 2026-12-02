// Servidor HTTP local (porta efêmera em 127.0.0.1) que faz o papel do endpoint da Brevo.
// Guarda cada POST recebido e responde como a Brevo: 201 com messageId, ou o status/modo pedido.
const http = require("node:http");

// mode: "ok" (201), "error" (status + JSON de erro) ou "hang" (nunca responde, para testar timeout).
async function startFakeBrevo({ mode = "ok", status = 401, message = "bad key" } = {}) {
	const requests = [];
	const sockets = new Set();
	const server = http.createServer((req, res) => {
		let raw = "";
		req.on("data", (d) => (raw += d));
		req.on("end", () => {
			requests.push({ method: req.method, path: req.url, headers: req.headers, body: raw ? JSON.parse(raw) : null });
			if (mode === "hang") return;
			const ok = mode === "ok";
			res.writeHead(ok ? 201 : status, { "content-type": "application/json" });
			res.end(JSON.stringify(ok ? { messageId: `fake-${requests.length}` } : { message }));
		});
	});
	server.on("connection", (s) => {
		sockets.add(s);
		s.on("close", () => sockets.delete(s));
	});
	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
	return {
		requests,
		url: `http://127.0.0.1:${server.address().port}/v3/smtp/email`,
		close: () => new Promise((resolve) => {
			for (const s of sockets) s.destroy();
			server.close(resolve);
		}),
	};
}

module.exports = { startFakeBrevo };
