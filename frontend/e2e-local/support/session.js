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
