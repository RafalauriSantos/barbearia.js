const AppointmentsRepository = require("../repositories/appointmentsRepository");
const ProfissionaisRepository = require("../repositories/profissionaisRepository");
const PaymentMethodsRepository = require("../repositories/paymentMethodsRepository");
const ClientsRepository = require("../repositories/clientsRepository");
const ServicesRepository = require("../repositories/servicesRepository");
const ProductsRepository = require("../repositories/productsRepository");
import { AppError } from "../lib/errors";

function isAdmin(user: any): boolean {
	return user?.role === "admin";
}

function roundMoney(value: any): number {
	return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

function todayInSaoPaulo(): string {
	return new Intl.DateTimeFormat("en-CA", {
		timeZone: "America/Sao_Paulo",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(new Date());
}

function sumItems(items: any[] = []): number {
	return (Array.isArray(items) ? items : []).reduce(
		(sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 1),
		0,
	);
}

function resolveGrossValue(payload: Record<string, any>, fallbackAppointment?: any): number {
	if (payload.value !== undefined) return Number(payload.value || 0);
	if (Array.isArray(payload.services) || Array.isArray(payload.products)) {
		return sumItems(payload.services) + sumItems(payload.products);
	}
	return Number(fallbackAppointment?.value || 0);
}

async function withPaymentSnapshot(
	payload: Record<string, any>,
	fallbackAppointment: any = null,
	negocioId?: string,
) {
	const effectiveStatus =
		payload.status !== undefined ? payload.status : fallbackAppointment?.status;
	const paymentMethodId =
		payload.payment_method_id ??
		payload.forma_pagamento_id ??
		fallbackAppointment?.payment_method_id ??
		fallbackAppointment?.forma_pagamento_id ??
		null;

	if (effectiveStatus !== "paid") {
		if (payload.status !== undefined) {
			return {
				...payload,
				payment_method_id: null,
				forma_pagamento_id: null,
				payment_fee_percent: 0,
				payment_fee_value: 0,
				net_value: resolveGrossValue(payload, fallbackAppointment),
				payment_date: null,
			};
		}
		return payload;
	}

	const gross = resolveGrossValue(payload, fallbackAppointment);
	let feePercent = 0;
	if (!paymentMethodId) {
		throw new AppError(
			400,
			"PAYMENT_METHOD_REQUIRED",
			"Informe a forma de pagamento.",
		);
	}
	if (paymentMethodId) {
		const paymentMethod = await PaymentMethodsRepository.findById(
			paymentMethodId,
			{ negocioId },
		);
		if (!paymentMethod || !paymentMethod.active) {
			throw new AppError(
				400,
				"PAYMENT_METHOD_INVALID",
				"Forma de pagamento invalida.",
			);
		}
		feePercent = Number(paymentMethod.fee_percent || 0);
	}
	const feeValue = roundMoney((gross * feePercent) / 100);
	const netValue = roundMoney(Math.max(gross - feeValue, 0));

	return {
		...payload,
		payment_method_id: paymentMethodId,
		forma_pagamento_id: paymentMethodId,
		payment_fee_percent: feePercent,
		payment_fee_value: feeValue,
		net_value: netValue,
		payment_date:
			payload.payment_date ||
			fallbackAppointment?.payment_date ||
			(fallbackAppointment ?
				todayInSaoPaulo()
			: 	payload.day_key || payload.data || todayInSaoPaulo()),
	};
}

async function resolveCatalogItems(items: any[], repository: any, negocioId: string, type: string) {
	return Promise.all(
		(Array.isArray(items) ? items : []).map(async (item) => {
			const catalogItem = await repository.findById(item.id, { negocioId });
			if (!catalogItem || catalogItem.active === false) {
				throw new AppError(
					400,
					"CATALOG_ITEM_INVALID",
					`${type} nao pertence a este negocio ou esta inativo.`,
				);
			}

			if (type === "Servico") {
				const itemPrice =
					item.price !== undefined && item.price !== null && !isNaN(Number(item.price)) ?
						Number(item.price)
					:	Number(catalogItem.price || 0);

				return {
					id: catalogItem.id,
					name: catalogItem.name,
					price: itemPrice,
					quantity: Number(item.quantity || 1),
				};
			}

			return {
				id: catalogItem.id,
				name: catalogItem.name,
				price: Number(catalogItem.price || 0),
				quantity: Number(item.quantity || 1),
				purchase_type: catalogItem.purchase_type || "avista",
				cost_price: Number(catalogItem.cost_price || 0),
				supplier_name: catalogItem.supplier_name || "",
				seller_commission_percent: Number(
					catalogItem.seller_commission_percent || 0,
				),
			};
		}),
	);
}

async function withCanonicalCatalog(payload: Record<string, any>, negocioId: string, existing: any = null) {
	const servicesProvided =
		Array.isArray(payload.services) || payload.service_id !== undefined;
	const productsProvided = Array.isArray(payload.products);
	if (!servicesProvided && !productsProvided) return payload;

	let requestedServices = payload.services;
	if (!Array.isArray(requestedServices) && payload.service_id) {
		requestedServices = [{ id: payload.service_id, quantity: 1 }];
	}

	const services =
		servicesProvided ?
			await resolveCatalogItems(
				requestedServices || [],
				ServicesRepository,
				negocioId,
				"Servico",
			)
		: 	existing?.services || [];
	const products =
		productsProvided ?
			await resolveCatalogItems(
				payload.products,
				ProductsRepository,
				negocioId,
				"Produto",
			)
		: 	existing?.products || [];

	const customGrossValue =
		payload.value !== undefined && payload.value !== null && !isNaN(Number(payload.value)) ?
			Number(payload.value)
		:	undefined;

	return {
		...payload,
		services,
		products,
		value:
			customGrossValue !== undefined ?
				customGrossValue
			:	sumItems(services) + sumItems(products),
		...(services.length === 1 ?
			{
				service_id: services[0].id,
				service_name: services[0].name,
			}
		: 	{}),
	};
}

async function assertClientAccess(clientId: string | null | undefined, user: any, targetProfissionalId: string) {
	if (!clientId) return null;
	const client = await ClientsRepository.findFixedClientById(clientId, {
		negocioId: user.negocio_id,
		profissionalId: user.role === "admin" ? null : user.profissional_id,
	});
	if (!client) {
		throw new AppError(404, "CLIENT_NOT_FOUND", "Cliente fixo nao encontrado.");
	}
	if (client.profissional_id && client.profissional_id !== targetProfissionalId) {
		throw new AppError(
			409,
			"CLIENT_PROFISSIONAL_MISMATCH",
			"O cliente fixo pertence a outro profissional.",
		);
	}
	return client;
}

async function assertNoScheduleConflict({
	id,
	negocioId,
	profissionalId,
	date,
	time,
}: {
	id?: string;
	negocioId: string;
	profissionalId: string;
	date: string;
	time: string;
}) {
	if (!profissionalId || !date || !time) return;
	if (typeof AppointmentsRepository.findConflict !== "function") return;
	const conflict = await AppointmentsRepository.findConflict({
		negocioId,
		profissionalId,
		date,
		time,
		excludeId: id,
	});
	if (conflict) {
		throw new AppError(
			409,
			"APPOINTMENT_CONFLICT",
			"Este profissional ja possui um agendamento nesse horario.",
		);
	}
}

function assertNegocioContext(user: any) {
	if (!user?.negocio_id) {
		throw new AppError(
			403,
			"NEGOCIO_CONTEXT_REQUIRED",
			"Usuario sem negocio vinculado.",
		);
	}
}

function assertProfissionalContext(user: any) {
	if (!user?.profissional_id) {
		throw new AppError(
			403,
			"PROFISSIONAL_CONTEXT_REQUIRED",
			"Usuario sem profissional vinculado.",
		);
	}
}

async function assertProfissionalBelongsToShop(profissionalId: string, negocioId: string) {
	const profissional = await ProfissionaisRepository.findByIdInNegocio(
		profissionalId,
		negocioId,
	);
	if (!profissional) {
		throw new AppError(
			403,
			"PROFISSIONAL_FORBIDDEN",
			"Profissional nao pertence a este negocio.",
		);
	}
	return profissional;
}

async function resolveTargetProfissional(user: any, payload: Record<string, any> = {}) {
	assertNegocioContext(user);

	if (!isAdmin(user)) {
		assertProfissionalContext(user);
		return user.profissional_id;
	}

	const requestedProfissionalId = payload.profissional_id || user.profissional_id;
	if (!requestedProfissionalId) {
		throw new AppError(
			400,
			"PROFISSIONAL_REQUIRED",
			"Informe o profissional do atendimento.",
		);
	}

	await assertProfissionalBelongsToShop(requestedProfissionalId, user.negocio_id);
	return requestedProfissionalId;
}

export async function listAppointments(
	{ data, day_key, profissional_id }: { data?: string; day_key?: string; profissional_id?: string } = {},
	user: any = {},
) {
	assertNegocioContext(user);

	let filterProfissionalId = profissional_id;
	if (!isAdmin(user)) {
		assertProfissionalContext(user);
		filterProfissionalId = user.profissional_id;
	} else if (filterProfissionalId) {
		await assertProfissionalBelongsToShop(filterProfissionalId, user.negocio_id);
	}

	return AppointmentsRepository.findAll({
		date: data || day_key,
		negocioId: user.negocio_id,
		profissionalId: filterProfissionalId,
	});
}

export async function createAppointment(payload: Record<string, any>, user: any) {
	if (payload) {
		delete payload.net_value;
		delete payload.payment_fee_value;
		delete payload.payment_fee_percent;
	}
	const profissionalId = await resolveTargetProfissional(user, payload);
	const canonicalPayload = await withCanonicalCatalog(
		payload,
		user.negocio_id,
	);
	await assertClientAccess(canonicalPayload.cliente_id, user, profissionalId);
	await assertNoScheduleConflict({
		negocioId: user.negocio_id,
		profissionalId,
		date: canonicalPayload.data || canonicalPayload.day_key,
		time: canonicalPayload.hora || canonicalPayload.time_slot,
	});
	const payloadWithPayment = await withPaymentSnapshot(
		canonicalPayload,
		null,
		user.negocio_id,
	);
	const appointment = await AppointmentsRepository.create(
		{ ...payloadWithPayment, profissional_id: profissionalId },
		{ negocioId: user.negocio_id, profissionalId, userId: user.id },
	);
	return appointment;
}

export async function updateAppointment(id: string, updates: Record<string, any>, user: any) {
	assertNegocioContext(user);

	if (
		updates &&
		(updates.net_value !== undefined ||
			updates.payment_fee_value !== undefined ||
			updates.payment_fee_percent !== undefined)
	) {
		throw new AppError(
			400,
			"READONLY_FIELD",
			"Nao e permitido alterar diretamente campos calculados (net_value, payment_fee_value).",
		);
	}

	const existing = await AppointmentsRepository.findById(id, {
		negocioId: user.negocio_id,
	});
	if (!existing) throw new AppError(404, "NOT_FOUND", "Appointment not found");

	const existingStatus =
		existing.status ||
		(existing.status_pagamento === "pago" ? "paid" : existing.status_pagamento);

	if (existingStatus === "paid" && updates) {
		const isChangingStatus =
			updates.status !== undefined &&
			updates.status !== "paid" &&
			updates.status !== "pago";
		const isChangingFinancials =
			updates.value !== undefined ||
			updates.services !== undefined ||
			updates.products !== undefined ||
			updates.payment_method_id !== undefined ||
			updates.forma_pagamento_id !== undefined;

		if (isChangingStatus || isChangingFinancials) {
			throw new AppError(
				400,
				"APPOINTMENT_PAID_FINANCIAL_EDIT_FORBIDDEN",
				"Agendamentos pagos nao podem ter valores financeiros, servicos, produtos ou forma de pagamento alterados.",
			);
		}
	}

	let payload = updates;
	if (!isAdmin(user)) {
		assertProfissionalContext(user);
		if (existing.profissional_id !== user.profissional_id) {
			throw new AppError(
				403,
				"APPOINTMENT_FORBIDDEN",
				"Voce nao pode editar atendimento de outro profissional.",
			);
		}
		payload = { ...updates, profissional_id: user.profissional_id };
	} else if (updates && updates.profissional_id) {
		await assertProfissionalBelongsToShop(updates.profissional_id, user.negocio_id);
	}

	payload = await withCanonicalCatalog(payload, user.negocio_id, existing);
	payload = await withPaymentSnapshot(payload, existing, user.negocio_id);
	const targetProfissionalId = payload.profissional_id || existing.profissional_id;
	await assertClientAccess(payload.cliente_id ?? existing.cliente_id, user, targetProfissionalId);
	await assertNoScheduleConflict({
		id,
		negocioId: user.negocio_id,
		profissionalId: targetProfissionalId,
		date: payload.data || payload.day_key || existing.day_key,
		time: payload.hora || payload.time_slot || existing.time_slot,
	});

	const appointment = await AppointmentsRepository.update(id, payload, {
		negocioId: user.negocio_id,
		userId: user.id,
	});
	return appointment;
}

export async function deleteAppointment(id: string, user: any) {
	assertNegocioContext(user);

	const existing = await AppointmentsRepository.findById(id, {
		negocioId: user.negocio_id,
	});
	if (!existing) throw new AppError(404, "NOT_FOUND", "Appointment not found");
	if (!isAdmin(user)) {
		assertProfissionalContext(user);
		if (existing.profissional_id !== user.profissional_id) {
			throw new AppError(
				403,
				"APPOINTMENT_FORBIDDEN",
				"Voce nao pode excluir atendimento de outro profissional.",
			);
		}
	}

	await AppointmentsRepository.remove(id, {
		negocioId: user.negocio_id,
		userId: user.id,
	});
	return true;
}

if (typeof module !== "undefined" && module.exports) { module.exports = {
	listAppointments,
	createAppointment,
	updateAppointment,
	deleteAppointment,
}; }
export default {
	listAppointments,
	createAppointment,
	updateAppointment,
	deleteAppointment,
};
