// Registra os pedidos reais do navegador à API local (método, caminho e corpo), sem interceptar nem alterar nenhum.
import { API_URL } from "./world.js";

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

export function normalize(text) {
	return text.replace(UUID, "<id>").replace(/\d{4}-\d{2}-\d{2}/g, "<data>");
}

export function recordRequests(page) {
	const log = [];
	const byRequest = new Map();
	page.on("request", (request) => {
		if (!request.url().startsWith(API_URL)) return;
		const url = new URL(request.url());
		let body = null;
		try {
			body = request.postDataJSON();
		} catch {
			body = null;
		}
		const entry = { method: request.method(), path: url.pathname, query: url.search, body, startedAt: performance.now(), endedAt: null };
		byRequest.set(request, entry);
		log.push(entry);
	});
	page.on("requestfinished", (request) => {
		const entry = byRequest.get(request);
		if (entry) entry.endedAt = performance.now();
	});
	return {
		all: () => log.slice(),
		// Pedidos que gravam (tudo menos GET e /auth), na ordem em que saíram.
		writes: () => log.filter((r) => r.method !== "GET" && !r.path.startsWith("/auth")),
		gets: (prefix) => log.filter((r) => r.method === "GET" && r.path.startsWith(prefix)),
		shape: (r) => `${r.method} ${normalize(r.path)}${r.body ? ` ${normalize(JSON.stringify(r.body))}` : ""}`,
	};
}
