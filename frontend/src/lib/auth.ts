const ACCESS_TOKEN_KEY = "gestor_barbearia_access_token";
const REFRESH_TOKEN_KEY = "gestor_barbearia_refresh_token";
const LEGACY_ACCESS_TOKEN_KEY = "kash_flow_access_token";
const LEGACY_REFRESH_TOKEN_KEY = "kash_flow_refresh_token";

export interface SessionTokens {
	accessToken?: string;
	refreshToken?: string;
}

function getStorage(): Storage | null {
	if (typeof window === "undefined") return null;
	try {
		return window.localStorage;
	} catch {
		// Navegador bloqueou o armazenamento: segue sem persistir.
		return null;
	}
}

export function getAccessToken(): string {
	const storage = getStorage();
	if (!storage) return "";
	return (
		storage.getItem(ACCESS_TOKEN_KEY) ||
		storage.getItem(LEGACY_ACCESS_TOKEN_KEY) ||
		""
	);
}

export function getRefreshToken(): string {
	const storage = getStorage();
	if (!storage) return "";
	return (
		storage.getItem(REFRESH_TOKEN_KEY) ||
		storage.getItem(LEGACY_REFRESH_TOKEN_KEY) ||
		""
	);
}

export function setAccessToken(token?: string | null): void {
	const storage = getStorage();
	if (!storage) return;
	if (!token) {
		storage.removeItem(ACCESS_TOKEN_KEY);
		storage.removeItem(LEGACY_ACCESS_TOKEN_KEY);
		return;
	}
	storage.setItem(ACCESS_TOKEN_KEY, token);
	storage.removeItem(LEGACY_ACCESS_TOKEN_KEY);
}

export function setRefreshToken(token?: string | null): void {
	const storage = getStorage();
	if (!storage) return;
	if (!token) {
		storage.removeItem(REFRESH_TOKEN_KEY);
		storage.removeItem(LEGACY_REFRESH_TOKEN_KEY);
		return;
	}
	storage.setItem(REFRESH_TOKEN_KEY, token);
	storage.removeItem(LEGACY_REFRESH_TOKEN_KEY);
}

export function setSessionTokens(session: SessionTokens = {}): void {
	setAccessToken(session.accessToken);
	setRefreshToken(session.refreshToken);
}

export function clearAccessToken(): void {
	const storage = getStorage();
	if (!storage) return;
	storage.removeItem(ACCESS_TOKEN_KEY);
	storage.removeItem(LEGACY_ACCESS_TOKEN_KEY);
}

export function clearSessionTokens(): void {
	const storage = getStorage();
	if (!storage) return;
	storage.removeItem(ACCESS_TOKEN_KEY);
	storage.removeItem(REFRESH_TOKEN_KEY);
	storage.removeItem(LEGACY_ACCESS_TOKEN_KEY);
	storage.removeItem(LEGACY_REFRESH_TOKEN_KEY);
}

// Formato antigo (barbearia_id/barbeiro_id): descarta usuário, cache e fila offline _v1; os tokens ficam e o usuário volta de /auth/me.
const LEGACY_V1_KEYS = [
	"gestor_barbearia_auth_user_v1",
	"gestor_barbearia_data_cache_v1",
	"gestor_barbearia_offline_appointment_queue_v1",
];

export function removeLegacyV1Storage(): void {
	const storage = getStorage();
	LEGACY_V1_KEYS.forEach((key) => storage?.removeItem(key));
}
