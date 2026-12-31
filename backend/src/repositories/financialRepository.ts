import supabase from "../lib/supabase";

function isMissingPaymentSnapshotColumn(error: any): boolean {
	const text = `${error?.code || ""} ${error?.message || ""} ${
		error?.details || ""
	}`;
	return [
		"taxa_pagamento_percentual",
		"taxa_pagamento_valor",
		"valor_liquido",
		"data_pagamento",
	].some((column) => text.includes(column));
}

export async function findPaidAppointments({
	negocioId,
	profissionalId,
	startDate,
	endDate,
}: {
	negocioId: string;
	profissionalId?: string;
	startDate?: string;
	endDate?: string;
}): Promise<any[]> {
	let query = supabase
		.from("agendamentos")
		.select(
			"id,total,valor_manual,valor_liquido,taxa_pagamento_valor,taxa_pagamento_percentual,data,data_pagamento,negocio_id,profissional_id,status_pagamento,forma_pagamento_id,profissionais(id,nome,comissao_percent),formas_pagamento(id,codigo,nome),agendamento_produtos(*)",
		)
		.eq("negocio_id", negocioId)
		.eq("status_pagamento", "pago");

	if (profissionalId) {
		query = query.eq("profissional_id", profissionalId);
	}
	if (startDate) {
		query = query.gte("data_pagamento", startDate);
	}
	if (endDate) {
		query = query.lte("data_pagamento", endDate);
	}

	const { data, error } = await query.order("data_pagamento", { ascending: true });
	if (error && isMissingPaymentSnapshotColumn(error)) {
		let legacyQuery = supabase
			.from("agendamentos")
			.select(
				"id,total,valor_manual,data,negocio_id,profissional_id,status_pagamento,forma_pagamento_id,profissionais(id,nome,comissao_percent),formas_pagamento(id,codigo,nome),agendamento_produtos(*)",
			)
			.eq("negocio_id", negocioId)
			.eq("status_pagamento", "pago");

		if (profissionalId) {
			legacyQuery = legacyQuery.eq("profissional_id", profissionalId);
		}
		if (startDate) {
			legacyQuery = legacyQuery.gte("data", startDate);
		}
		if (endDate) {
			legacyQuery = legacyQuery.lte("data", endDate);
		}

		const legacyResult = await legacyQuery.order("data", { ascending: true });
		if (legacyResult.error) throw legacyResult.error;
		return legacyResult.data || [];
	}
	if (error) throw error;
	return data || [];
}

export async function findPaidManualReceivables(filters: any): Promise<any[]> {
	const ReceivablesRepository = require("./receivablesRepository");
	const rows = await ReceivablesRepository.findPaidManual(filters);
	return rows.map(ReceivablesRepository.toFinancialRow);
}

if (typeof module !== "undefined" && module.exports) { module.exports = {
	findPaidAppointments,
	findPaidManualReceivables,
}; }
export default {
	findPaidAppointments,
	findPaidManualReceivables,
};
