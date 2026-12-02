import { describe, expect, it } from "vitest";
import { scheduleIdleTask } from "./ociosidade";

const esperar = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("scheduleIdleTask (sem requestIdleCallback, como no jsdom)", () => {
	it("executa a tarefa", async () => {
		let chamadas = 0;
		scheduleIdleTask(() => {
			chamadas += 1;
		});
		await esperar(20);
		expect(chamadas).toBe(1);
	});

	it("nao executa depois de cancelada", async () => {
		let chamadas = 0;
		const cancelar = scheduleIdleTask(() => {
			chamadas += 1;
		});
		cancelar();
		await esperar(20);
		expect(chamadas).toBe(0);
	});
});
