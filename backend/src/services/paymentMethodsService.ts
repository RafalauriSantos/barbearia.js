const PaymentMethodsRepository = require("../repositories/paymentMethodsRepository");
import { AppError } from "../lib/errors";

function isMissingFeeColumn(error: any): boolean {
	const text = `${error?.code || ""} ${error?.message || ""} ${
		error?.details || ""
	}`;
	return text.includes("taxa_percentual") || text.includes("ordem");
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

function assertAdmin(user: any) {
	if (user?.role !== "admin") {
		throw new AppError(
			403,
			"ADMIN_REQUIRED",
			"Somente o dono pode alterar formas de pagamento.",
		);
	}
}

export async function listPaymentMethods(user: any) {
	assertNegocioContext(user);
	return PaymentMethodsRepository.findAll({ negocioId: user.negocio_id });
}

export async function updatePaymentMethod(id: string, updates: Record<string, any>, user: any) {
	assertNegocioContext(user);
	assertAdmin(user);
	const context = { negocioId: user.negocio_id };
	const existing = await PaymentMethodsRepository.findById(id, context);
	if (!existing) {
		throw new AppError(404, "NOT_FOUND", "Forma de pagamento nao encontrada.");
	}
	try {
		return await PaymentMethodsRepository.update(id, updates, context);
	} catch (error) {
		if (isMissingFeeColumn(error)) {
			throw new AppError(
				409,
				"PAYMENT_METHOD_MIGRATION_REQUIRED",
				"Atualize o banco de dados antes de salvar taxas de pagamento.",
			);
		}
		throw error;
	}
}

if (typeof module !== "undefined" && module.exports) { module.exports = {
	listPaymentMethods,
	updatePaymentMethod,
}; }
export default {
	listPaymentMethods,
	updatePaymentMethod,
};
