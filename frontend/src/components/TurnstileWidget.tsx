import { useEffect, useRef, useState } from "react";

declare global {
	interface Window {
		turnstile?: {
			render: (
				container: HTMLElement,
				options: {
					sitekey: string | null;
					theme?: string;
					callback?: (token: string) => void;
					"error-callback"?: (err: unknown) => void;
					"expired-callback"?: () => void;
				},
			) => string;
			remove: (widgetId: string) => void;
		};
		__VITEST_ENVIRONMENT__?: boolean;
	}
}

const SCRIPT_ID = "cf-turnstile-script";
const SCRIPT_URL =
	"https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

export interface TurnstileWidgetProps {
	siteKey?: string;
	onSuccess?: (token: string) => void;
	onError?: (err: unknown) => void;
	onExpire?: () => void;
	theme?: string;
	className?: string;
}

export function TurnstileWidget({
	siteKey,
	onSuccess,
	onError,
	onExpire,
	theme = "auto",
	className = "",
}: TurnstileWidgetProps) {
	const containerRef = useRef<HTMLDivElement>(null);
	const widgetIdRef = useRef<string | null>(null);

	// Guarda sempre a versão mais recente dos callbacks. Eles mudam a cada render
	// do pai; se entrassem nas dependências do efeito, o widget seria recriado a
	// cada render e a verificação nunca terminaria.
	const onSuccessRef = useRef(onSuccess);
	const onErrorRef = useRef(onError);
	const onExpireRef = useRef(onExpire);
	onSuccessRef.current = onSuccess;
	onErrorRef.current = onError;
	onExpireRef.current = onExpire;

	const envKey = import.meta.env?.VITE_TURNSTILE_SITE_KEY;
	const validEnvKey = (envKey && envKey !== "undefined" && envKey.trim().length > 0) ? envKey.trim() : null;
	const validPropKey = (siteKey && siteKey !== "undefined" && siteKey.trim().length > 0) ? siteKey.trim() : null;
	const activeSiteKey = validPropKey || validEnvKey;

	const isLocalDev =
		!activeSiteKey ||
		import.meta.env?.DEV ||
		import.meta.env?.MODE === "development" ||
		import.meta.env?.MODE === "test" ||
		(typeof process !== "undefined" && (process.env?.NODE_ENV === "development" || process.env?.NODE_ENV === "test")) ||
		(typeof window !== "undefined" && window.__VITEST_ENVIRONMENT__) ||
		(typeof window !== "undefined" && (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"));

	const [status, setStatus] = useState<"loading" | "ready" | "error">(isLocalDev ? "ready" : "loading");

	useEffect(() => {
		// In local dev/test mode, issue dummy token immediately and bypass external iframe completely
		if (isLocalDev) {
			setStatus("ready");
			if (onSuccessRef.current) {
				onSuccessRef.current("dummy-turnstile-token");
			}
			return;
		}

		let isMounted = true;

		function renderWidget() {
			if (!containerRef.current || !window.turnstile) return;

			try {
				if (widgetIdRef.current !== null) {
					window.turnstile.remove(widgetIdRef.current);
				}

				widgetIdRef.current = window.turnstile.render(containerRef.current, {
					sitekey: activeSiteKey,
					theme,
					callback: (token) => {
						if (isMounted && onSuccessRef.current) onSuccessRef.current(token);
					},
					"error-callback": (err) => {
						if (isMounted) {
							setStatus("error");
							if (onErrorRef.current) onErrorRef.current(err);
						}
					},
					"expired-callback": () => {
						if (isMounted && onExpireRef.current) onExpireRef.current();
					},
				});

				if (isMounted) setStatus("ready");
			} catch (err) {
				if (isMounted) {
					setStatus("error");
					if (onErrorRef.current) onErrorRef.current(err);
				}
			}
		}

		// Check if script already loaded
		if (window.turnstile) {
			renderWidget();
		} else {
			let script = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
			if (!script) {
				script = document.createElement("script");
				script.id = SCRIPT_ID;
				script.src = SCRIPT_URL;
				script.async = true;
				script.defer = true;
				document.head.appendChild(script);
			}

			const handleLoad = () => {
				if (window.turnstile && isMounted) {
					renderWidget();
				}
			};

			const handleError = (err: Event) => {
				if (isMounted) {
					setStatus("error");
					if (onErrorRef.current) onErrorRef.current(err);
				}
			};

			script.addEventListener("load", handleLoad);
			script.addEventListener("error", handleError);

			return () => {
				isMounted = false;
				script?.removeEventListener("load", handleLoad);
				script?.removeEventListener("error", handleError);
				if (widgetIdRef.current !== null && window.turnstile) {
					try {
						window.turnstile.remove(widgetIdRef.current);
					} catch (e) {
						// Ignore cleanup error if container already unmounted
					}
				}
			};
		}

		return () => {
			isMounted = false;
			if (widgetIdRef.current !== null && window.turnstile) {
				try {
					window.turnstile.remove(widgetIdRef.current);
				} catch (e) {
					// Ignore cleanup error
				}
			}
		};
	}, [activeSiteKey, isLocalDev, theme]);

	if (isLocalDev) {
		return (
			<div className={`turnstile-wrapper my-3 ${className}`}>
				<div ref={containerRef} data-testid="turnstile-container" className="hidden" />
			</div>
		);
	}

	return (
		<div className={`turnstile-wrapper my-3 ${className}`}>
			<div ref={containerRef} data-testid="turnstile-container" />
			{status === "loading" && (
				<div
					data-testid="turnstile-loading"
					className="text-xs text-stone-400 flex items-center gap-2 py-1"
				>
					<span className="inline-block w-3 h-3 border-2 border-stone-400 border-t-transparent rounded-full animate-spin" />
					Carregando proteção anti-bot...
				</div>
			)}
			{status === "error" && (
				<div
					data-testid="turnstile-error"
					className="text-xs text-rose-500 py-1"
				>
					Erro ao carregar proteção anti-bot. Recarregue a página.
				</div>
			)}
		</div>
	);
}

export default TurnstileWidget;
