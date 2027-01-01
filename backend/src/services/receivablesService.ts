const ReceivablesRepository = require("../repositories/receivablesRepository");
const ProfissionaisRepository = require("../repositories/profissionaisRepository");
const PaymentMethodsRepository = require("../repositories/paymentMethodsRepository");
const ClientsRepository = require("../repositories/clientsRepository");
const AppointmentsService = require("./appointmentsService");
const AuditService = require("./auditService");
import { AppError } from "../lib/errors";

function todayInSaoPaulo(): string {
	return new Intl.DateTimeFormat("en-CA", {
		timeZone: "America/Sao_Paulo",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(new Date());
}

function roundMoney(value: any): number {
	return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

function getReadContext(user: any, requestedProfissionalId?: string) {
	if (!user?.negocio_id) {
		throw new AppError(403, "NEGOCIO_CONTEXT_REQUIRED", "Usuario sem negocio vinculado.");
	}
	if (user.role !== "admin" && !user.profissional_id) {
		throw new AppError(403, "PROFISSIONAL_CONTEXT_REQUIRED", "Usuario sem profissional vinculado.");
	}
	return {
		negocioId: user.negocio_id,
		profissionalId: user.role === "admin" ? requestedProfissionalId || null : user.profissional_id,
	};
}

async function resolveWriteProfissional(user: any, requestedProfissionalId?: string) {
	const context = getReadContext(user);
	const profissionalId =
		user.role === "admin" ? requestedProfissionalId || user.profissional_id : user.profissional_id;
	if (!profissionalId) {
		throw new AppError(400, "PROFISSIONAL_REQUIRED", "Informe o profissional responsavel.");
	}
	const profissional = await ProfissionaisRepository.findByIdInNegocio(
		profissionalId,
		context.negocioId,
	);
	if (!profissional) {
		throw new AppError(403, "PROFISSIONAL_FORBIDDEN", "Profissional nao pertence a este negocio.");
	}
	return { ...context, profissionalId };
}

async function ensureReceivable(id: string, user: any) {
	const context = getReadContext(user);
	const receivable = await ReceivablesRepository.findById(id, context);
	if (!receivable) {
		throw new AppError(404, "RECEIVABLE_NOT_FOUND", "Cobranca nao encontrada.");
	}
	return { receivable, context };
}

export async function list(query: Record<string, any> = {}, user: any) {
	const context = getReadContext(user, query.profissional_id);
	return ReceivablesRepository.findAll({
		...context,
		status: query.status || "aberto",
		startDate: query.start_date,
		endDate: query.end_date,
		search: query.search,
	});
}

function assertAdminWrite(user: any) {
	if (user?.role !== "admin") {
		throw new AppError(
			403,
			"RECEIVABLES_FORBIDDEN",
			"Apenas administradores podem gerenciar cobrancas.",
		);
	}
}

export async function create(payload: Record<string, any>, user: any) {
	assertAdminWrite(user);
	const context = await resolveWriteProfissional(user, payload.profissional_id);
	if (payload.cliente_id) {
		const client = await ClientsRepository.findFixedClientById(payload.cliente_id, {
			negocioId: context.negocioId,
			profissionalId: user.role === "admin" ? null : context.profissionalId,
		});
		if (!client || (client.profissional_id && client.profissional_id !== context.profissionalId)) {
			throw new AppError(404, "CLIENT_NOT_FOUND", "Cliente fixo nao encontrado.");
		}
	}
	return ReceivablesRepository.createManual(payload, {
		...context,
		userId: user.id,
	});
}

export async function update(id: string, payload: Record<string, any>, user: any) {
	assertAdminWrite(user);
	const { receivable, context } = await ensureReceivable(id, user);
	if (receivable.status !== "aberto") {
		throw new AppError(409, "RECEIVABLE_CLOSED", "Apenas cobrancas abertas podem ser editadas.");
	}
	if (receivable.agendamento_id) {
		throw new AppError(
			409,
			"APPOINTMENT_RECEIVABLE",
			"Edite os dados desta cobranca diretamente no agendamento.",
		);
	}
	let updates = payload;
	if (payload.profissional_id) {
		const writeContext = await resolveWriteProfissional(user, payload.profissional_id);
		updates = { ...payload, profissional_id: writeContext.profissionalId };
	}
	return ReceivablesRepository.update(id, updates, context);
}

export async function receive(id: string, payload: Record<string, any>, user: any) {
	assertAdminWrite(user);
	const { receivable, context } = await ensureReceivable(id, user);
	if (receivable.status === "pago") return receivable;
	if (receivable.status !== "aberto") {
		throw new AppError(409, "RECEIVABLE_CLOSED", "Esta cobranca nao esta aberta.");
	}

	const method = await PaymentMethodsRepository.findById(payload.payment_method_id, {
		negocioId: context.negocioId,
	});
	if (!method || !method.active || method.code === "fiado") {
		throw new AppError(400, "PAYMENT_METHOD_INVALID", "Forma de pagamento invalida.");
	}
	const paymentDate = payload.payment_date || todayInSaoPaulo();

	let updatedResult: any;
	if (receivable.agendamento_id) {
		await AppointmentsService.updateAppointment(
			receivable.agendamento_id,
			{
				status: "paid",
				payment_method_id: method.id,
				payment_date: paymentDate,
			},
			user,
		);
		updatedResult = await ReceivablesRepository.findById(id, context);
	} else {
		const feePercent = Number(method.fee_percent || 0);
		const feeValue = roundMoney((receivable.value * feePercent) / 100);
		updatedResult = await ReceivablesRepository.update(
			id,
			{
				status: "pago",
				payment_method_id: method.id,
				payment_fee_percent: feePercent,
				payment_fee_value: feeValue,
				net_value: roundMoney(receivable.value - feeValue),
				payment_date: paymentDate,
			},
			context,
		);
	}

	await AuditService.logResourceChange({
		action: "RECEIVABLE_RECEIVED",
		resourceType: "receivable",
		resourceId: id,
		user,
		oldValues: { status: receivable.status },
		newValues: { status: "pago", payment_method_id: method.id, payment_date: paymentDate },
	});

	return updatedResult;
}

export async function cancel(id: string, user: any) {
	assertAdminWrite(user);
	const { receivable, context } = await ensureReceivable(id, user);
	if (receivable.agendamento_id) {
		throw new AppError(
			409,
			"APPOINTMENT_RECEIVABLE",
			"Edite o pagamento diretamente no agendamento.",
		);
	}
	if (receivable.status === "pago") {
		throw new AppError(409, "RECEIVABLE_PAID", "Cobranca paga nao pode ser cancelada.");
	}
	return ReceivablesRepository.update(id, { status: "cancelado" }, context);
}

if (typeof module !== "undefined" && module.exports) { module.exports = {
	list,
	create,
	update,
	receive,
	cancel,
}; }
export default {
	list,
	create,
	update,
	receive,
	cancel,
};
