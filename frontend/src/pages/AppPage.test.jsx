import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	clearStartupMetrics,
	getStartupMetricsSnapshot,
} from "@/lib/startupMetrics";
import AppPage from "./AppPage";

const storeMock = vi.hoisted(() => ({
	deleteAppointment: vi.fn(),
	formatCurrency: vi.fn(),
	formatDateDisplay: vi.fn(),
	formatDayKey: vi.fn(),
	getCachedAppointmentsForDay: vi.fn(),
	getCachedProfissionais: vi.fn(),
	getCachedDaySummaryFromAppointments: vi.fn(),
	getCachedPaymentMethods: vi.fn(),
	getCachedProducts: vi.fn(),
	getCachedProfile: vi.fn(),
	getCachedServices: vi.fn(),
	getAppointmentsForDayWithFilters: vi.fn(),
	getDaySummaryFromAppointments: vi.fn(),
	isToday: vi.fn(),
	loadProducts: vi.fn(),
	loadServices: vi.fn(),
	loadProfissionais: vi.fn(),
	loadPaymentMethods: vi.fn(),
	loadProfile: vi.fn(),
	updateAppointment: vi.fn(),
}));

vi.mock("@/context/AuthContext", () => ({
	useAuth: () => ({
		user: {
			id: "user-owner",
			role: "admin",
			profissional_id: "profissional-owner",
			nome: "Rafael",
			email: "rafael@example.com",
		},
	}),
}));

vi.mock("@/lib/store", () => storeMock);

function makeSummary(list) {
	return list.reduce(
		(summary, appointment) => {
			const value = Number(appointment.value || 0);
			if (appointment.status === "paid") summary.totalReceived += value;
			if (appointment.status === "fiado") summary.toCollect += value;
			summary.totalClients += 1;
			return summary;
		},
		{
			totalReceived: 0,
			totalClients: 0,
			totalIncome: 0,
			totalExpenses: 0,
			paid: 0,
			pending: 0,
			toCollect: 0,
			overdue: 0,
		},
	);
}

function deferred() {
	let resolve;
	let reject;
	const promise = new Promise((promiseResolve, promiseReject) => {
		resolve = promiseResolve;
		reject = promiseReject;
	});
	return { promise, resolve, reject };
}

beforeEach(() => {
	vi.clearAllMocks();
	clearStartupMetrics();
	if (!HTMLElement.prototype.setPointerCapture) {
		HTMLElement.prototype.setPointerCapture = vi.fn();
	}
	if (!HTMLElement.prototype.releasePointerCapture) {
		HTMLElement.prototype.releasePointerCapture = vi.fn();
	}
	if (!HTMLElement.prototype.hasPointerCapture) {
		HTMLElement.prototype.hasPointerCapture = vi.fn(() => true);
	}
	storeMock.formatCurrency.mockImplementation(
		(value) => `R$ ${Number(value || 0).toFixed(2)}`,
	);
	storeMock.formatDateDisplay.mockReturnValue("30 mai");
	storeMock.formatDayKey.mockReturnValue("2026-05-30");
	storeMock.isToday.mockReturnValue(true);
	storeMock.loadProfile.mockResolvedValue({
		nomeNegocio: "Gestor Barbearia Prime",
		nomeProfissional: "Rafael",
		fotoProfissionalUrl: "https://cdn.example.com/rafael.png",
	});
	storeMock.loadServices.mockResolvedValue([]);
	storeMock.loadProducts.mockResolvedValue([]);
	storeMock.loadPaymentMethods.mockResolvedValue([
		{
			id: "method-pix",
			code: "pix",
			name: "Pix",
			fee_percent: 0,
		},
		{
			id: "method-credit",
			code: "cartao_credito",
			name: "Cartao de credito",
			fee_percent: 1.71,
		},
	]);
	storeMock.updateAppointment.mockResolvedValue({});
	storeMock.loadProfissionais.mockResolvedValue([
		{
			id: "profissional-owner",
			name: "Rafael Owner",
			usuario_id: "user-owner",
		},
		{ id: "profissional-bia", name: "Bia Santos" },
		{ id: "profissional-caio", name: "Caio Lima" },
	]);
	storeMock.getAppointmentsForDayWithFilters.mockImplementation(
		async (_dayKey, filters = {}) => {
			if (filters.profissional_id === "profissional-bia") {
				return [
					{
						id: "appt-bia",
						client_name: "Cliente Bia",
						time_slot: "10:00",
						value: 50,
						status: "fiado",
					},
				];
			}

			if (filters.profissional_id === "profissional-owner") {
				return [
					{
						id: "appt-owner",
						client_name: "Cliente Owner",
						time_slot: "09:00",
						value: 100,
						status: "paid",
					},
				];
			}

			return [];
		},
	);
	storeMock.getDaySummaryFromAppointments.mockImplementation(
		async (_dayKey, list) => makeSummary(list),
	);
});

describe("AppPage profissional avatar row", () => {
	it("keeps catalog and payment methods out of the critical dashboard load", async () => {
		const appointmentsRequest = deferred();
		storeMock.getAppointmentsForDayWithFilters.mockReturnValue(
			appointmentsRequest.promise,
		);
		storeMock.getDaySummaryFromAppointments.mockResolvedValue(makeSummary([]));

		render(
			<MemoryRouter initialEntries={["/app"]}>
				<AppPage />
			</MemoryRouter>,
		);

		await waitFor(() => {
			expect(storeMock.getAppointmentsForDayWithFilters).toHaveBeenCalled();
		});
		expect(getStartupMetricsSnapshot().marks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ name: "app-page:start" }),
			]),
		);

		expect(storeMock.loadServices).not.toHaveBeenCalled();
		expect(storeMock.loadProducts).not.toHaveBeenCalled();
		expect(storeMock.loadPaymentMethods).not.toHaveBeenCalled();

		appointmentsRequest.resolve([]);
		await waitFor(() => {
			expect(storeMock.getDaySummaryFromAppointments).toHaveBeenCalled();
		});
		await waitFor(() => {
			expect(storeMock.loadServices).toHaveBeenCalledWith({ force: false });
			expect(storeMock.loadProducts).toHaveBeenCalledWith({ force: false });
			expect(storeMock.loadPaymentMethods).toHaveBeenCalledWith({
				force: false,
			});
		});
		expect(getStartupMetricsSnapshot().marks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ name: "background:catalog:start" }),
				expect.objectContaining({ name: "background:catalog:end" }),
				expect.objectContaining({
					name: "background:payment-methods:start",
				}),
				expect.objectContaining({
					name: "background:payment-methods:end",
				}),
			]),
		);
	});

	it("opens on the user agenda and renders only other profissionais", async () => {
		render(
			<MemoryRouter initialEntries={["/app"]}>
				<AppPage />
			</MemoryRouter>,
		);

		expect(await screen.findByText("sua agenda")).toBeTruthy();
		expect(await screen.findByAltText("Rafael")).toBeTruthy();
		await waitFor(() => {
			expect(storeMock.getAppointmentsForDayWithFilters).toHaveBeenCalledWith(
				"2026-05-30",
				{ profissional_id: "profissional-owner" },
				{ force: false },
			);
		});

		expect(screen.queryByText("Todos")).toBeNull();
		expect(screen.queryByText("Rafael Owner")).toBeNull();
		expect(await screen.findByText("Bia Santos")).toBeTruthy();
		expect(screen.getByText("Caio Lima")).toBeTruthy();
		expect(screen.queryByRole("button", { name: /minha agenda/i })).toBeNull();
	});

	it("selects an external profissional and can return to the user agenda", async () => {
		render(
			<MemoryRouter initialEntries={["/app"]}>
				<AppPage />
			</MemoryRouter>,
		);

		const biaButton = (await screen.findByText("Bia Santos")).closest("button");
		fireEvent.click(biaButton);

		expect(await screen.findByText("agenda de Bia Santos")).toBeTruthy();
		await waitFor(() => {
			expect(
				storeMock.getAppointmentsForDayWithFilters.mock.calls.some(
					([dayKey, filters]) =>
						dayKey === "2026-05-30" &&
						filters?.profissional_id === "profissional-bia",
				),
			).toBe(true);
		});
		expect(screen.getByText("R$ 50.00")).toBeTruthy();

		fireEvent.click(screen.getByRole("button", { name: /minha agenda/i }));

		expect(await screen.findByText("sua agenda")).toBeTruthy();
		await waitFor(() => {
			expect(
				storeMock.getAppointmentsForDayWithFilters.mock.calls.some(
					([dayKey, filters]) =>
						dayKey === "2026-05-30" &&
						filters?.profissional_id === "profissional-owner",
				),
			).toBe(true);
		});
		expect(screen.queryByRole("button", { name: /minha agenda/i })).toBeNull();
	});

	it("hides the row when there are no other profissionais", async () => {
		storeMock.loadProfissionais.mockResolvedValueOnce([
			{
				id: "profissional-owner",
				name: "Rafael Owner",
				usuario_id: "user-owner",
			},
		]);

		render(
			<MemoryRouter initialEntries={["/app"]}>
				<AppPage />
			</MemoryRouter>,
		);

		expect(await screen.findByText("sua agenda")).toBeTruthy();
		await waitFor(() => {
			expect(storeMock.loadProfissionais).toHaveBeenCalled();
		});

		expect(screen.queryByText("Todos")).toBeNull();
		expect(screen.queryByText("Rafael Owner")).toBeNull();
		expect(screen.queryByRole("button", { name: /minha agenda/i })).toBeNull();
	});

	it("opens payment confirmation and marks appointment as paid after right swipe", async () => {
		let status = "normal";
		storeMock.getAppointmentsForDayWithFilters.mockImplementation(
			async (_dayKey, filters = {}) => {
				if (filters.profissional_id !== "profissional-owner") return [];
				return [
					{
						id: "appt-owner",
						client_name: "Cliente Owner",
						time_slot: "09:00",
						value: 100,
						status,
					},
				];
			},
		);
		storeMock.updateAppointment.mockImplementation(async (_id, updates) => {
			status = updates.status;
			return {
				id: "appt-owner",
				client_name: "Cliente Owner",
				time_slot: "09:00",
				value: 100,
				status,
			};
		});

		render(
			<MemoryRouter initialEntries={["/app"]}>
				<AppPage />
			</MemoryRouter>,
		);

		const row = await screen.findByRole("button", { name: /Cliente Owner/i });
		fireEvent.mouseDown(row, {
			clientX: 120,
			clientY: 30,
			button: 0,
			buttons: 1,
		});
		fireEvent.mouseMove(row, {
			clientX: 220,
			clientY: 34,
			buttons: 1,
		});
		fireEvent.mouseUp(row, {
			clientX: 220,
			clientY: 34,
			buttons: 0,
		});

		expect(await screen.findByText("Receber atendimento")).toBeTruthy();
		expect(screen.getByText("Pix")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: /confirmar pagamento/i }));

		await waitFor(() => {
			expect(storeMock.updateAppointment).toHaveBeenCalledWith("appt-owner", {
				status: "paid",
				payment_method_id: "method-pix",
				payment_date: "2026-05-30",
				prazo_date: null,
			});
		});
	});

	it("expands the last payment method when the grid has an odd count", async () => {
		storeMock.loadPaymentMethods.mockResolvedValueOnce([
			{ id: "method-pix", code: "pix", name: "Pix", fee_percent: 0 },
			{ id: "method-cash", code: "dinheiro", name: "Dinheiro", fee_percent: 0 },
			{ id: "method-debit", code: "cartao_debito", name: "Cartao de debito", fee_percent: 1 },
			{ id: "method-credit", code: "cartao_credito", name: "Cartao de credito", fee_percent: 2 },
			{ id: "method-installments", code: "credito_parcelado", name: "Credito parcelado", fee_percent: 3 },
		]);
		storeMock.getAppointmentsForDayWithFilters.mockResolvedValue([
			{
				id: "appt-owner",
				client_name: "Cliente Owner",
				time_slot: "09:00",
				value: 100,
				status: "normal",
			},
		]);

		render(
			<MemoryRouter initialEntries={["/app"]}>
				<AppPage />
			</MemoryRouter>,
		);

		const row = await screen.findByRole("button", { name: /Cliente Owner/i });
		fireEvent.mouseDown(row, { clientX: 120, clientY: 30, button: 0, buttons: 1 });
		fireEvent.mouseMove(row, { clientX: 220, clientY: 34, buttons: 1 });
		fireEvent.mouseUp(row, { clientX: 220, clientY: 34, buttons: 0 });

		expect(await screen.findByText("Receber atendimento")).toBeTruthy();
		const lastMethod = screen.getByRole("button", { name: /Credito parcelado/i });
		expect(lastMethod.className).toContain("col-span-2");
	});

	it("marks a pending appointment as fiado when swiped left", async () => {
		let status = "normal";
		storeMock.getAppointmentsForDayWithFilters.mockImplementation(
			async (_dayKey, filters = {}) => {
				if (filters.profissional_id !== "profissional-owner") return [];
				return [
					{
						id: "appt-owner",
						client_name: "Cliente Owner",
						time_slot: "09:00",
						value: 100,
						status,
					},
				];
			},
		);
		storeMock.updateAppointment.mockImplementation(async (_id, updates) => {
			status = updates.status;
			return {
				id: "appt-owner",
				client_name: "Cliente Owner",
				time_slot: "09:00",
				value: 100,
				status,
			};
		});

		render(
			<MemoryRouter initialEntries={["/app"]}>
				<AppPage />
			</MemoryRouter>,
		);

		const row = await screen.findByRole("button", { name: /Cliente Owner/i });
		fireEvent.mouseDown(row, {
			clientX: 220,
			clientY: 30,
			button: 0,
			buttons: 1,
		});
		fireEvent.mouseMove(row, {
			clientX: 120,
			clientY: 34,
			buttons: 1,
		});
		fireEvent.mouseUp(row, {
			clientX: 120,
			clientY: 34,
			buttons: 0,
		});

		await waitFor(() => {
			expect(storeMock.updateAppointment).toHaveBeenCalledWith("appt-owner", {
				status: "fiado",
				prazo_date: null,
			});
		});
	});

	it("keeps forced refreshes for operational status updates", async () => {
		let status = "normal";
		storeMock.getAppointmentsForDayWithFilters.mockImplementation(
			async (_dayKey, filters = {}) => {
				if (filters.profissional_id !== "profissional-owner") return [];
				return [
					{
						id: "appt-owner",
						client_name: "Cliente Owner",
						time_slot: "09:00",
						value: 100,
						status,
					},
				];
			},
		);
		storeMock.updateAppointment.mockImplementation(async (_id, updates) => {
			status = updates.status;
			return {
				id: "appt-owner",
				client_name: "Cliente Owner",
				time_slot: "09:00",
				value: 100,
				status,
			};
		});

		render(
			<MemoryRouter initialEntries={["/app"]}>
				<AppPage />
			</MemoryRouter>,
		);

		const row = await screen.findByRole("button", { name: /Cliente Owner/i });
		storeMock.getAppointmentsForDayWithFilters.mockClear();
		storeMock.getDaySummaryFromAppointments.mockClear();

		fireEvent.mouseDown(row, {
			clientX: 220,
			clientY: 30,
			button: 0,
			buttons: 1,
		});
		fireEvent.mouseMove(row, {
			clientX: 120,
			clientY: 34,
			buttons: 1,
		});
		fireEvent.mouseUp(row, {
			clientX: 120,
			clientY: 34,
			buttons: 0,
		});

		await waitFor(() => {
			expect(storeMock.getAppointmentsForDayWithFilters).toHaveBeenCalledWith(
				"2026-05-30",
				{ profissional_id: "profissional-owner" },
				{ force: true },
			);
			expect(storeMock.getDaySummaryFromAppointments).toHaveBeenCalledWith(
				"2026-05-30",
				expect.any(Array),
				{ force: true },
			);
		});
	});
});
