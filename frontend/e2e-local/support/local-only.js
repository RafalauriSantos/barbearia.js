// Trava da suíte local: qualquer destino que não seja a própria máquina aborta antes de abrir página ou subir servidor.
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

export function assertLocalUrl(name, value) {
	let host = null;
	try {
		host = new URL(value).hostname;
	} catch {
		// URL inválida cai na mensagem abaixo.
	}
	if (!host || !LOCAL_HOSTS.has(host)) {
		throw new Error(`${name} aponta para "${host ?? "URL inválida"}" (esperado 127.0.0.1/localhost). Suíte local abortada, 0 testes executados.`);
	}
}
