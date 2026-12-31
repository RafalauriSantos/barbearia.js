// Front end iniciado com a API apontada para uma porta sem servidor (ver playwright.local.config.js).
export const API_DOWN_APP_URL = "http://127.0.0.1:5174";

// Entra no app com os tokens de um login real da API local (sem repetir a tela de login em todo teste).
export async function openWithSession(page, session, url = "/app") {
	await page.addInitScript(({ accessToken, refreshToken }) => {
		if (window.sessionStorage.getItem("e2e-local-session")) return;
		window.sessionStorage.setItem("e2e-local-session", "1");
		window.localStorage.setItem("gestor_barbearia_access_token", accessToken);
		window.localStorage.setItem("gestor_barbearia_refresh_token", refreshToken);
	}, session);
	await page.goto(url);
}
