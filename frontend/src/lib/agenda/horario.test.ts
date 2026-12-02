import { describe, expect, it } from "vitest";
import { getDefaultTimeSlot, toTimeLabel } from "./horario";

describe("toTimeLabel", () => {
	it("formata minutos como HH:MM", () => {
		expect(toTimeLabel(0)).toBe("00:00");
		expect(toTimeLabel(9 * 60 + 5)).toBe("09:05");
		expect(toTimeLabel(20 * 60)).toBe("20:00");
	});
});

describe("getDefaultTimeSlot", () => {
	const at = (hours: number, minutes: number) => new Date(2026, 11, 1, hours, minutes);

	it("arredonda para cima de 30 em 30 minutos", () => {
		expect(getDefaultTimeSlot(at(10, 1))).toBe("10:30");
		expect(getDefaultTimeSlot(at(10, 30))).toBe("10:30");
		expect(getDefaultTimeSlot(at(10, 31))).toBe("11:00");
	});

	it("nunca antes das 09:00", () => {
		expect(getDefaultTimeSlot(at(6, 10))).toBe("09:00");
	});

	it("nunca depois das 20:00", () => {
		expect(getDefaultTimeSlot(at(23, 45))).toBe("20:00");
	});

	it("usa a hora atual quando nao recebe data", () => {
		expect(getDefaultTimeSlot()).toMatch(/^\d{2}:(00|30)$/);
	});
});
