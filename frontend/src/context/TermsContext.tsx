import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { getCachedProfile, loadProfile } from "@/lib/store";

export interface Term {
	singular: string;
	plural: string;
}
export type TermKey = "profissional" | "cliente" | "atendimento";
export type Terms = Record<TermKey, Term>;

export const DEFAULT_TERMS: Terms = {
	profissional: { singular: "Profissional", plural: "Profissionais" },
	cliente: { singular: "Cliente", plural: "Clientes" },
	atendimento: { singular: "Atendimento", plural: "Atendimentos" },
};

// Termo vazio ou ausente cai no padrão, campo a campo.
export function resolveTerms(raw?: Partial<Record<TermKey, Partial<Term>>> | null): Terms {
	const pick = (key: TermKey): Term => ({
		singular: raw?.[key]?.singular?.trim() || DEFAULT_TERMS[key].singular,
		plural: raw?.[key]?.plural?.trim() || DEFAULT_TERMS[key].plural,
	});
	return {
		profissional: pick("profissional"),
		cliente: pick("cliente"),
		atendimento: pick("atendimento"),
	};
}

const TermsContext = createContext<Terms>(DEFAULT_TERMS);

// Lê os termos do perfil que o app já carrega e cacheia (store.ts); recarrega em "profile-updated".
export function TermsProvider({ children }: { children: React.ReactNode }) {
	const { user } = useAuth();
	const [raw, setRaw] = useState<any>(() => getCachedProfile()?.termos);

	useEffect(() => {
		if (!user) return;
		let mounted = true;
		const load = () =>
			loadProfile()
				.then((profile: any) => mounted && setRaw(profile?.termos))
				.catch(() => {});
		load();
		window.addEventListener("profile-updated", load);
		return () => {
			mounted = false;
			window.removeEventListener("profile-updated", load);
		};
	}, [user]);

	const terms = useMemo(() => resolveTerms(user ? raw : null), [user, raw]);
	return <TermsContext.Provider value={terms}>{children}</TermsContext.Provider>;
}

export function useTerms(): Terms {
	return useContext(TermsContext);
}
