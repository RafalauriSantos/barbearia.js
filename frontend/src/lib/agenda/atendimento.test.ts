import { describe, expect, it } from "vitest";
import { formatFiadoLabel, getAppointmentSummary } from "./atendimento";

describe("formatFiadoLabel", () => {
	it("retorna vazio sem prazo", () => {
		expect(formatFiadoLabel()).toBe("");
		expect(formatFiadoLabel(null)).toBe("");
		expect(formatFiadoLabel("")).toBe("");
	});

	it("formata dia/mes sem zero a esquerda", () => {
		expect(formatFiadoLabel("2026-03-05")).toBe("5/3");
		expect(formatFiadoLabel("2026-12-31")).toBe("31/12");
	});
});

describe("getAppointmentSummary", () => {
	it("junta servicos e produtos, com quantidade quando maior que 1", () => {
		expect(
			getAppointmentSummary({
				services: [{ name: "Corte" }, { name: "Barba" }],
				products: [
					{ name: "Pomada", quantity: 1 },
					{ name: "Gel", quantity: 2 },
				],
			}),
		).toBe("Corte, Barba, Pomada, 2x Gel");
	});

	it("ignora itens sem nome", () => {
		expect(
			getAppointmentSummary({ services: [{ name: "" }, { name: "Corte" }] }),
		).toBe("Corte");
	});

	it("cai para service_name e depois para Atendimento", () => {
		expect(getAppointmentSummary({ service_name: "Corte antigo" })).toBe(
			"Corte antigo",
		);
		expect(getAppointmentSummary({ services: "x", products: null })).toBe(
			"Atendimento",
		);
	});
});
