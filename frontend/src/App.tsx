import {
	BrowserRouter,
	Route,
	Routes,
	useLocation,
} from "react-router-dom";
import { Component, lazy, Suspense, useEffect } from "react";
import { warmUpApi } from "@/lib/api/client";
import { APP_NAME } from "@/lib/brand";
import LandingPage from "./pages/LandingPage";
import LoginPage from "./pages/LoginPage";
import ForgotPasswordPage from "./pages/ForgotPasswordPage";
import VerifyEmailPage from "./pages/VerifyEmailPage";
import VerifyCodePage from "./pages/VerifyCodePage";
import AcceptInvitePage from "./pages/AcceptInvitePage";

import AuthGate from "./components/AuthGate";
import AppPage from "./pages/AppPage";
import SettingsPage from "./pages/SettingsPage";
import ServicesPage from "./pages/ServicesPage";
import ClientsPage from "./pages/ClientsPage";
import FinancialPage from "./pages/FinancialPage";
import ExpensesPage from "./pages/ExpensesPage";
import TeamPage from "./pages/TeamPage";

const NotFound = lazy(() => import("./pages/NotFound"));

const SITE_URL = "https://barbearia-app.pages.dev";
const LANDING_TITLE = `${APP_NAME} | Sistema de agenda e caixa para negócios de serviços`;
const LANDING_DESCRIPTION =
	"Sistema simples para negócios de serviços controlarem agenda, caixa, equipe, produtos, despesas e fiados em um painel operacional.";
const LAST_PATH_KEY = "gestor_barbearia_last_path";

function upsertMeta(selector: string, attributes: Record<string, string>) {
	let element = document.head.querySelector(selector);
	if (!element) {
		element = document.createElement("meta");
		document.head.appendChild(element);
	}

	Object.entries(attributes).forEach(([key, value]) => {
		element.setAttribute(key, value);
	});
}

function upsertCanonical(href: string) {
	let element = document.head.querySelector("link[rel='canonical']");
	if (!element) {
		element = document.createElement("link");
		element.setAttribute("rel", "canonical");
		document.head.appendChild(element);
	}

	element.setAttribute("href", href);
}

function RouteSeo() {
	const { pathname } = useLocation();

	useEffect(() => {
		const isAuthRoute = [
			"/app",
			"/team",
			"/clients",
			"/financial",
			"/expenses",
			"/services",
			"/settings",
		].some((path) => pathname.startsWith(path));

		if (isAuthRoute) {
			try {
				localStorage.setItem(LAST_PATH_KEY, pathname);
			} catch {
				// Ignore storage errors in restricted contexts
			}
		}

		const isLanding = pathname === "/";
		const isDuplicateLanding = pathname === "/welcome";
		const robots = isLanding ? "index, follow" : "noindex, nofollow";
		const canonical = isLanding || isDuplicateLanding ? `${SITE_URL}/` : (
			`${SITE_URL}${pathname}`
		);
		const title =
			isLanding || isDuplicateLanding ? LANDING_TITLE : APP_NAME;

		document.title = title;
		upsertMeta("meta[name='description']", {
			name: "description",
			content: LANDING_DESCRIPTION,
		});
		upsertMeta("meta[name='robots']", {
			name: "robots",
			content: robots,
		});
		upsertMeta("meta[property='og:url']", {
			property: "og:url",
			content: canonical,
		});
		upsertMeta("meta[property='og:title']", {
			property: "og:title",
			content: title,
		});
		upsertMeta("meta[name='twitter:title']", {
			name: "twitter:title",
			content: title,
		});
		upsertCanonical(canonical);
	}, [pathname]);

	return null;
}

function RouteLoading() {
	return (
		<div className="app-shell flex items-center justify-center bg-background px-4">
			<div className="w-full max-w-md rounded-lg border border-border bg-card p-4">
				<p className="font-mono-ui text-[10px] uppercase text-foreground-faint">
					Carregando tela
				</p>
				<div className="mt-3 h-3 rounded bg-muted" />
				<div className="mt-2 h-3 w-2/3 rounded bg-muted" />
			</div>
		</div>
	);
}

function AppRoutes() {
	return (
		<Suspense fallback={<RouteLoading />}>
			<Routes>
				<Route path="/" element={<LandingPage />} />
				<Route path="/welcome" element={<LandingPage />} />
				<Route element={<AuthGate />}>
					<Route path="/login" element={<LoginPage />} />
					<Route path="/verify-email" element={<VerifyEmailPage />} />
					<Route path="/verify-code" element={<VerifyCodePage />} />
					<Route path="/forgot-password" element={<ForgotPasswordPage />} />
					<Route path="/accept-invite" element={<AcceptInvitePage />} />
				</Route>
				<Route element={<AuthGate requireAuth />}>
					<Route path="/app" element={<AppPage />} />
					<Route path="/services" element={<ServicesPage />} />
					<Route path="/clients" element={<ClientsPage />} />
					<Route path="/team" element={<TeamPage />} />
					<Route path="/financial" element={<FinancialPage />} />
					<Route path="/expenses" element={<ExpensesPage />} />
					<Route path="/settings" element={<SettingsPage />} />
				</Route>
				<Route path="*" element={<NotFound />} />
			</Routes>
		</Suspense>
	);
}

interface ErrorBoundaryProps {
	children: React.ReactNode;
}

interface ErrorBoundaryState {
	hasError: boolean;
	errorType: "chunk" | "other" | null;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
	constructor(props: ErrorBoundaryProps) {
		super(props);
		this.state = { hasError: false, errorType: null };
	}

	static getDerivedStateFromError(error: any): ErrorBoundaryState {
		const isChunkError =
			error.name === "ChunkLoadError" ||
			error.message?.includes("Failed to fetch dynamically imported module");
		return { hasError: true, errorType: isChunkError ? "chunk" : "other" };
	}

	componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
		console.error("ErrorBoundary caught an error", error, errorInfo);
	}

	render() {
		if (this.state.hasError) {
			if (this.state.errorType === "chunk") {
				return (
					<div className="app-shell flex items-center justify-center bg-background px-4">
						<div className="w-full max-w-md rounded-lg border border-border bg-card p-6 text-center">
							<h2 className="text-lg font-bold text-foreground">Sem conexão com a internet</h2>
							<p className="mt-2 text-sm text-foreground-faint">
								Não foi possível carregar a página atual. Verifique sua conexão e tente novamente.
							</p>
							<button
								onClick={() => window.location.reload()}
								className="mt-4 w-full rounded bg-primary py-2 px-4 text-primary-foreground font-medium hover:bg-primary/90 transition-colors"
							>
								Recarregar página
							</button>
						</div>
					</div>
				);
			}
			return (
				<div className="app-shell flex items-center justify-center bg-background px-4">
					<div className="w-full max-w-md rounded-lg border border-border bg-card p-6 text-center">
						<h2 className="text-lg font-bold text-destructive">Algo deu errado</h2>
						<p className="mt-2 text-sm text-foreground-faint">
							Ocorreu um erro inesperado ao carregar esta página.
						</p>
						<button
							onClick={() => window.location.reload()}
							className="mt-4 w-full rounded bg-primary py-2 px-4 text-primary-foreground font-medium hover:bg-primary/90 transition-colors"
						>
							Recarregar página
						</button>
					</div>
				</div>
			);
		}

		return this.props.children;
	}
}

// Define as rotas principais do sistema.
// Junta todas as telas e decide qual abrir por rota.
const App = () => {
	useEffect(() => {
		warmUpApi();
	}, []);

	return (
		<BrowserRouter>
			<RouteSeo />
			<ErrorBoundary>
				<AppRoutes />
			</ErrorBoundary>
		</BrowserRouter>
	);
};
export default App;
