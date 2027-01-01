import React, {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useState,
} from "react";
import {
	clearSessionTokens,
	getAccessToken,
	setSessionTokens,
} from "@/lib/auth";
import {
	login as loginRequest,
	me as fetchCurrentUser,
	register as registerRequest,
	verifyEmailCode as verifyEmailCodeRequest,
	acceptInvite as acceptInviteRequest,
} from "@/lib/api/auth.api";
import {
	clearAppDataCache,
	configureAppDataCache,
} from "@/lib/store";
import { SESSION_EXPIRED_EVENT, AppApiError } from "@/lib/api/client";

export interface AuthUser {
	id: string;
	email: string;
	nome: string;
	role: "admin" | "profissional";
	negocio_id: string;
	profissional_id?: string | null;
	foto_url?: string | null;
}

export interface AuthContextType {
	user: AuthUser | null;
	isLoading: boolean;
	isAuthenticated: boolean;
	login: (credentials: { email?: string; password?: string }) => Promise<AuthUser>;
	signup: (data: { email?: string; password?: string; turnstileToken?: string }) => Promise<unknown>;
	verifyEmailCode: (data: { email?: string; code?: string }) => Promise<unknown>;
	acceptInvite: (data: { token: string; password?: string; nome?: string }) => Promise<AuthUser>;
	logout: () => void;
	reloadUser: () => Promise<AuthUser | null>;
}

const AuthContext = createContext<AuthContextType | null>(null);
// Exceção documentada: o prefixo gestor_barbearia_ é marca e fica; o formato é versionado (_v2) porque mudaram as chaves negocio_id/profissional_id.
const AUTH_USER_SNAPSHOT_KEY = "gestor_barbearia_auth_user_v2";

function getStorage(): Storage | null {
	if (typeof window === "undefined") return null;
	try {
		return window.localStorage;
	} catch {
		// Navegador bloqueou o armazenamento: segue sem persistir.
		return null;
	}
}

function readUserSnapshot(): AuthUser | null {
	const token = getAccessToken();
	if (!token) return null;

	try {
		const user = JSON.parse(
			getStorage()?.getItem(AUTH_USER_SNAPSHOT_KEY) || "null",
		);
		return user?.id ? user : null;
	} catch {
		return null;
	}
}

function writeUserSnapshot(user: AuthUser | null): void {
	const storage = getStorage();
	if (!storage) return;

	if (!user?.id) {
		storage.removeItem(AUTH_USER_SNAPSHOT_KEY);
		return;
	}

	storage.setItem(AUTH_USER_SNAPSHOT_KEY, JSON.stringify(user));
}

function clearUserSnapshot(): void {
	getStorage()?.removeItem(AUTH_USER_SNAPSHOT_KEY);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
	const [user, setUser] = useState<AuthUser | null>(() => {
		const cachedUser = readUserSnapshot();
		if (cachedUser) {
			configureAppDataCache(cachedUser);
		}
		return cachedUser;
	});
	const [isLoading, setIsLoading] = useState<boolean>(() => {
		return Boolean(getAccessToken() && !readUserSnapshot());
	});

	const clearAuthenticatedState = useCallback(() => {
		clearAppDataCache();
		clearSessionTokens();
		clearUserSnapshot();
		setUser(null);
		setIsLoading(false);
	}, []);

	const loadCurrentUser = useCallback(async (): Promise<AuthUser | null> => {
		const token = getAccessToken();
		if (!token) {
			setUser(null);
			clearUserSnapshot();
			setIsLoading(false);
			return null;
		}

		try {
			const currentUser = await fetchCurrentUser();
			configureAppDataCache(currentUser);
			writeUserSnapshot(currentUser);
			setUser(currentUser);
			return currentUser;
		} catch (error) {
			if (error instanceof AppApiError && error.kind === "network") {
				setIsLoading(false);
				return null;
			}
			clearAppDataCache();
			clearSessionTokens();
			clearUserSnapshot();
			setUser(null);
			return null;
		} finally {
			setIsLoading(false);
		}
	}, []);

	useEffect(() => {
		loadCurrentUser();
	}, [loadCurrentUser]);

	useEffect(() => {
		window.addEventListener(SESSION_EXPIRED_EVENT, clearAuthenticatedState);
		return () => {
			window.removeEventListener(
				SESSION_EXPIRED_EVENT,
				clearAuthenticatedState,
			);
		};
	}, [clearAuthenticatedState]);

	const login = useCallback(async ({ email, password }: { email?: string; password?: string }) => {
		const session = await loginRequest({ email, password });
		clearAppDataCache();
		clearUserSnapshot();
		setSessionTokens(session);
		const currentUser = await fetchCurrentUser();
		configureAppDataCache(currentUser);
		writeUserSnapshot(currentUser);
		setUser(currentUser);
		return currentUser;
	}, []);

	const signup = useCallback(async ({ email, password, turnstileToken }: { email?: string; password?: string; turnstileToken?: string }) => {
		return registerRequest({ email, password, turnstileToken });
	}, []);

	const verifyEmailCode = useCallback(async ({ email, code }: { email?: string; code?: string }) => {
		const session = await verifyEmailCodeRequest({ email, code });
		if (!session?.accessToken || !session?.refreshToken) {
			return session;
		}

		clearAppDataCache();
		clearUserSnapshot();
		setSessionTokens(session);
		const currentUser = await fetchCurrentUser();
		configureAppDataCache(currentUser);
		writeUserSnapshot(currentUser);
		setUser(currentUser);
		return { ...session, user: currentUser };
	}, []);

	const acceptInvite = useCallback(async ({ token, password, nome }: { token: string; password?: string; nome?: string }) => {
		const session = await acceptInviteRequest(token, { password, nome });
		clearAppDataCache();
		clearUserSnapshot();
		setSessionTokens(session);
		const currentUser = await fetchCurrentUser();
		configureAppDataCache(currentUser);
		writeUserSnapshot(currentUser);
		setUser(currentUser);
		return currentUser;
	}, []);

	const logout = clearAuthenticatedState;

	const value = useMemo(
		() => ({
			user,
			isLoading,
			isAuthenticated: Boolean(user),
			login,
			signup,
			verifyEmailCode,
			acceptInvite,
			logout,
			reloadUser: loadCurrentUser,
		}),
		[
			user,
			isLoading,
			login,
			signup,
			verifyEmailCode,
			acceptInvite,
			logout,
			loadCurrentUser,
		],
	);

	return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextType {
	const context = useContext(AuthContext);
	if (!context) {
		throw new Error("useAuth must be used inside AuthProvider");
	}
	return context;
}
