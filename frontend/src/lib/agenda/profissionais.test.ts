import { describe, expect, it } from "vitest";
import { getAvatarColor, getInitials, isOwnProfissional } from "./profissionais";

describe("getInitials", () => {
	it("retorna ? para vazio", () => {
		expect(getInitials()).toBe("?");
		expect(getInitials(null)).toBe("?");
		expect(getInitials("   ")).toBe("?");
	});

	it("usa duas letras de um nome so", () => {
		expect(getInitials("rafael")).toBe("RA");
	});

	it("usa primeira e ultima inicial", () => {
		expect(getInitials("  Joao  da Silva ")).toBe("JS");
	});
});

describe("getAvatarColor", () => {
	it("cicla pelas 6 cores", () => {
		expect(getAvatarColor(0)).toBe("#0f766e");
		expect(getAvatarColor(5)).toBe("#0f172a");
		expect(getAvatarColor(6)).toBe(getAvatarColor(0));
	});
});

describe("isOwnProfissional", () => {
	it("e falso sem profissional ou sem usuario", () => {
		expect(isOwnProfissional(undefined, { id: "1" })).toBe(false);
		expect(isOwnProfissional({ id: "1" }, undefined)).toBe(false);
	});

	it("reconhece por profissional_id, usuario_id e id", () => {
		expect(isOwnProfissional({ id: "b1" }, { profissional_id: "b1" })).toBe(true);
		expect(isOwnProfissional({ id: "b1", usuario_id: "u1" }, { id: "u1" })).toBe(true);
		expect(isOwnProfissional({ id: "u1" }, { id: "u1" })).toBe(true);
	});

	it("reconhece por e-mail sem diferenciar caixa nem espacos", () => {
		expect(
			isOwnProfissional({ id: "b1", email: " A@x.com " }, { id: "u2", email: "a@X.com" }),
		).toBe(true);
	});

	it("reconhece por nome (name ou nome)", () => {
		expect(isOwnProfissional({ id: "b1", nome: "Ana Paula" }, { id: "u2", name: "ana paula" })).toBe(true);
	});

	it("e falso para outro profissional", () => {
		expect(
			isOwnProfissional(
				{ id: "b2", usuario_id: "u9", email: "b@x.com", name: "Beto" },
				{ id: "u1", profissional_id: "b1", email: "a@x.com", nome: "Ana" },
			),
		).toBe(false);
	});

	it("nao casa quando e-mail e nome estao vazios", () => {
		expect(isOwnProfissional({ id: "b2" }, { id: "u1" })).toBe(false);
	});
});
