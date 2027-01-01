import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/lib/store", () => ({
	getCachedProfile: () => ({
		termos: { profissional: { singular: "Esteticista", plural: "Esteticistas" }, cliente: {} },
	}),
	loadProfile: () => new Promise(() => {}),
}));

import { DEFAULT_TERMS, resolveTerms, TermsProvider, useTerms } from "@/context/TermsContext";

function Probe() {
	const { profissional, cliente } = useTerms();
	return <p>{`${profissional.singular}/${profissional.plural}/${cliente.singular}`}</p>;
}

describe("resolveTerms", () => {
	it("usa os padrões sem termos ou com termos vazios", () => {
		expect(resolveTerms(undefined)).toEqual(DEFAULT_TERMS);
		expect(resolveTerms({})).toEqual(DEFAULT_TERMS);
		expect(resolveTerms({ cliente: { singular: "  ", plural: "" } })).toEqual(DEFAULT_TERMS);
	});

	it("aplica o termo configurado e mantém os demais padrões", () => {
		const terms = resolveTerms({ profissional: { singular: "Esteticista", plural: "Esteticistas" } });
		expect(terms.profissional).toEqual({ singular: "Esteticista", plural: "Esteticistas" });
		expect(terms.cliente).toEqual(DEFAULT_TERMS.cliente);
	});
});

describe("TermsProvider", () => {
	it("entrega os termos do perfil em cache", () => {
		render(<TermsProvider><Probe /></TermsProvider>);
		expect(screen.getByText("Esteticista/Esteticistas/Cliente")).toBeTruthy();
	});

	it("entrega os padrões fora do provider", () => {
		render(<Probe />);
		expect(screen.getByText("Profissional/Profissionais/Cliente")).toBeTruthy();
	});
});
