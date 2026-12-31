const FinancialRepository = require("../repositories/financialRepository");
const ProfissionaisRepository = require("../repositories/profissionaisRepository");
import { AppError } from "../lib/errors";

function isAdmin(user: any): boolean {
	return user?.role === "admin";
}

function roundMoney(value: any): number {
	return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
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

function getAppointmentTotal(row: any): number {
	return Number(row.total ?? row.valor_manual ?? 0);
}

function getPaymentFeeValue(row: any): number {
	return Number(row.taxa_pagamento_valor || 0);
}

function getAppointmentNetValue(row: any): number {
	const gross = getAppointmentTotal(row);
	const explicitNet = Number(row.valor_liquido || 0);
	if (explicitNet > 0 || gross === 0) return explicitNet;
	return Math.max(gross - getPaymentFeeValue(row), 0);
}

function getProfissionalRow(row: any) {
	if (Array.isArray(row.profissionais)) return row.profissionais[0] || null;
	return row.profissionais || null;
}

function getPaymentMethodRow(row: any) {
	if (Array.isArray(row.formas_pagamento)) {
		return row.formas_pagamento[0] || null;
	}
	return row.formas_pagamento || null;
}

function getProductRows(row: any): any[] {
	return Array.isArray(row.agendamento_produtos) ?
			row.agendamento_produtos
		:	[];
}

function getAppointmentDistribution(row: any) {
	const total = getAppointmentTotal(row);
	const fee = getPaymentFeeValue(row);
	const profissional = getProfissionalRow(row);
	const productSales = getProductRows(row).map(getProductSale);
	const productGross = productSales.reduce(
		(sum, product) => sum + product.total_vendido,
		0,
	);
	const productCost = productSales.reduce(
		(sum, product) => sum + product.total_custo,
		0,
	);
	const productCommission = productSales.reduce(
		(sum, product) => sum + product.comissao_profissional,
		0,
	);
	const serviceGross = Math.max(total - productGross, 0);
	const serviceFeeShare = total > 0 ? (fee * serviceGross) / total : 0;
	const serviceNet = Math.max(serviceGross - serviceFeeShare, 0);
	const serviceCommission =
		(serviceNet * Number(profissional?.comissao_percent || 0)) / 100;
	const profissionalShare = serviceCommission + productCommission;
	const shopShare = total - fee - productCost - profissionalShare;

	return {
		profissional,
		total,
		fee,
		net: getAppointmentNetValue(row),
		profissionalShare,
		shopShare,
	};
}

function getProductSale(item: any) {
	const quantity = Number(item.quantidade || item.quantity || 1) || 1;
	const unitPrice = Number(item.preco_unitario ?? item.price ?? 0);
	const gross = Number(item.subtotal ?? unitPrice * quantity);
	const unitCost = Number(item.custo_unitario ?? item.cost_price ?? 0);
	const cost = unitCost * quantity;
	const profit = Math.max(gross - cost, 0);
	const commissionPercent = Number(item.comissao_venda_percentual || 0);
	const profissionalCommission = (profit * commissionPercent) / 100;
	const supplierPayable =
		item.tipo_compra === "consignado" ? cost : 0;

	return {
		produto_id: item.produto_id || item.id || null,
		nome: item.nome_produto || item.name || "Produto",
		tipo_compra: item.tipo_compra || "avista",
		fornecedor: item.fornecedor || "Sem fornecedor",
		quantidade: quantity,
		total_vendido: gross,
		total_custo: cost,
		total_lucro: profit,
		fornecedor_pagar: supplierPayable,
		comissao_percentual: commissionPercent,
		comissao_profissional: profissionalCommission,
		lucro_negocio: profit - profissionalCommission,
	};
}

function createBucket({ profissionalId, nome, comissaoPercent }: any) {
	return {
		profissional_id: profissionalId,
		nome: nome || "Sem profissional",
		total_pago: 0,
		total_taxas: 0,
		total_liquido: 0,
		comissao_percent: Number(comissaoPercent || 0),
		parte_profissional: 0,
		parte_negocio: 0,
		quantidade_atendimentos: 0,
	};
}

function createProductBucket({ produtoId, nome, tipoCompra, fornecedor }: any) {
	return {
		produto_id: produtoId,
		nome: nome || "Produto",
		tipo_compra: tipoCompra || "avista",
		fornecedor: fornecedor || "Sem fornecedor",
		quantidade: 0,
		total_vendido: 0,
		total_custo: 0,
		total_lucro: 0,
		fornecedor_pagar: 0,
		comissao_profissional: 0,
		lucro_negocio: 0,
	};
}

function createSupplierBucket(fornecedor: string) {
	return {
		fornecedor: fornecedor || "Sem fornecedor",
		quantidade: 0,
		total_vendido: 0,
		total_custo: 0,
		total_lucro: 0,
		fornecedor_pagar: 0,
	};
}

function createPaymentMethodBucket({ methodId, codigo, nome }: any) {
	return {
		forma_pagamento_id: methodId,
		codigo: codigo || "sem_forma",
		nome: nome || "Sem forma",
		total_pago: 0,
		total_taxas: 0,
		total_liquido: 0,
		quantidade_atendimentos: 0,
	};
}

function finalizeBucket(bucket: any) {
	return {
		...bucket,
		total_pago: roundMoney(bucket.total_pago),
		total_taxas: roundMoney(bucket.total_taxas),
		total_liquido: roundMoney(bucket.total_liquido),
		comissao_percent: roundMoney(bucket.comissao_percent),
		parte_profissional: roundMoney(bucket.parte_profissional),
		parte_negocio: roundMoney(bucket.parte_negocio),
	};
}

function finalizePaymentMethodBucket(bucket: any) {
	return {
		...bucket,
		total_pago: roundMoney(bucket.total_pago),
		total_taxas: roundMoney(bucket.total_taxas),
		total_liquido: roundMoney(bucket.total_liquido),
	};
}

function finalizeProductBucket(bucket: any) {
	return {
		...bucket,
		quantidade: Number(bucket.quantidade || 0),
		total_vendido: roundMoney(bucket.total_vendido),
		total_custo: roundMoney(bucket.total_custo),
		total_lucro: roundMoney(bucket.total_lucro),
		fornecedor_pagar: roundMoney(bucket.fornecedor_pagar),
		comissao_profissional: roundMoney(bucket.comissao_profissional),
		lucro_negocio: roundMoney(bucket.lucro_negocio),
	};
}

function finalizeSupplierBucket(bucket: any) {
	return {
		...bucket,
		quantidade: Number(bucket.quantidade || 0),
		total_vendido: roundMoney(bucket.total_vendido),
		total_custo: roundMoney(bucket.total_custo),
		total_lucro: roundMoney(bucket.total_lucro),
		fornecedor_pagar: roundMoney(bucket.fornecedor_pagar),
	};
}

function buildSummaryByProfissional(rows: any[]) {
	const buckets = new Map();

	for (const row of rows) {
		const distribution = getAppointmentDistribution(row);
		const profissional = distribution.profissional;
		const profissionalId = row.profissional_id || profissional?.id || null;
		const key = profissionalId || "sem-profissional";
		const comissaoPercent = Number(profissional?.comissao_percent || 0);

		if (!buckets.has(key)) {
			buckets.set(
				key,
				createBucket({
					profissionalId,
					nome: profissional?.nome,
					comissaoPercent,
				}),
			);
		}

		const bucket = buckets.get(key);
		bucket.total_pago += distribution.total;
		bucket.total_taxas += distribution.fee;
		bucket.total_liquido += distribution.net;
		bucket.parte_profissional += distribution.profissionalShare;
		bucket.parte_negocio += distribution.shopShare;
		bucket.quantidade_atendimentos += 1;
	}

	return Array.from(buckets.values()).map(finalizeBucket);
}

function buildSummaryByPaymentMethod(rows: any[]) {
	const buckets = new Map();

	for (const row of rows) {
		const method = getPaymentMethodRow(row);
		const methodId = row.forma_pagamento_id || method?.id || null;
		const key = methodId || method?.codigo || "sem-forma";

		if (!buckets.has(key)) {
			buckets.set(
				key,
				createPaymentMethodBucket({
					methodId,
					codigo: method?.codigo,
					nome: method?.nome,
				}),
			);
		}

		const bucket = buckets.get(key);
		bucket.total_pago += getAppointmentTotal(row);
		bucket.total_taxas += getPaymentFeeValue(row);
		bucket.total_liquido += getAppointmentNetValue(row);
		bucket.quantidade_atendimentos += 1;
	}

	return Array.from(buckets.values()).map(finalizePaymentMethodBucket);
}

function buildProductSummary(rows: any[]) {
	const productBuckets = new Map();
	const supplierBuckets = new Map();
	const totals = {
		total_vendido: 0,
		total_custo: 0,
		total_lucro: 0,
		total_fornecedor_pagar: 0,
		total_comissao_profissionais: 0,
		total_lucro_negocio: 0,
		quantidade: 0,
	};

	for (const row of rows) {
		for (const productRow of getProductRows(row)) {
			const sale = getProductSale(productRow);
			const productKey = sale.produto_id || sale.nome;
			const supplierKey = sale.fornecedor || "Sem fornecedor";

			if (!productBuckets.has(productKey)) {
				productBuckets.set(
					productKey,
					createProductBucket({
						produtoId: sale.produto_id,
						nome: sale.nome,
						tipoCompra: sale.tipo_compra,
						fornecedor: sale.fornecedor,
					}),
				);
			}
			if (!supplierBuckets.has(supplierKey)) {
				supplierBuckets.set(supplierKey, createSupplierBucket(supplierKey));
			}

			const productBucket = productBuckets.get(productKey);
			productBucket.quantidade += sale.quantidade;
			productBucket.total_vendido += sale.total_vendido;
			productBucket.total_custo += sale.total_custo;
			productBucket.total_lucro += sale.total_lucro;
			productBucket.fornecedor_pagar += sale.fornecedor_pagar;
			productBucket.comissao_profissional += sale.comissao_profissional;
			productBucket.lucro_negocio += sale.lucro_negocio;

			const supplierBucket = supplierBuckets.get(supplierKey);
			supplierBucket.quantidade += sale.quantidade;
			supplierBucket.total_vendido += sale.total_vendido;
			supplierBucket.total_custo += sale.total_custo;
			supplierBucket.total_lucro += sale.total_lucro;
			supplierBucket.fornecedor_pagar += sale.fornecedor_pagar;

			totals.quantidade += sale.quantidade;
			totals.total_vendido += sale.total_vendido;
			totals.total_custo += sale.total_custo;
			totals.total_lucro += sale.total_lucro;
			totals.total_fornecedor_pagar += sale.fornecedor_pagar;
			totals.total_comissao_profissionais += sale.comissao_profissional;
			totals.total_lucro_negocio += sale.lucro_negocio;
		}
	}

	return {
		quantidade: Number(totals.quantidade || 0),
		total_vendido: roundMoney(totals.total_vendido),
		total_custo: roundMoney(totals.total_custo),
		total_lucro: roundMoney(totals.total_lucro),
		total_fornecedor_pagar: roundMoney(totals.total_fornecedor_pagar),
		total_comissao_profissionais: roundMoney(totals.total_comissao_profissionais),
		total_lucro_negocio: roundMoney(totals.total_lucro_negocio),
		resumo_por_produto: Array.from(productBuckets.values())
			.map(finalizeProductBucket)
			.sort((a, b) => b.total_vendido - a.total_vendido),
		resumo_por_fornecedor: Array.from(supplierBuckets.values())
			.map(finalizeSupplierBucket)
			.filter((row: any) => row.fornecedor_pagar > 0)
			.sort((a, b) => b.fornecedor_pagar - a.fornecedor_pagar),
	};
}

function buildAdminSummary(rows: any[]) {
	const resumoPorProfissional = buildSummaryByProfissional(rows);
	const resumoPorFormaPagamento = buildSummaryByPaymentMethod(rows);
	const resumoProdutos = buildProductSummary(rows);
	const totalPagoGeral = rows.reduce((sum, row) => sum + getAppointmentTotal(row), 0);
	const totalTaxas = rows.reduce((sum, row) => sum + getPaymentFeeValue(row), 0);
	const totalLiquido = rows.reduce(
		(sum, row) => sum + getAppointmentNetValue(row),
		0,
	);
	const totalProfissionais = resumoPorProfissional.reduce(
		(sum, row) => sum + row.parte_profissional,
		0,
	);
	const totalNegocio = resumoPorProfissional.reduce(
		(sum, row) => sum + row.parte_negocio,
		0,
	);

	return {
		total_pago_geral: roundMoney(totalPagoGeral),
		total_taxas: roundMoney(totalTaxas),
		total_liquido: roundMoney(totalLiquido),
		total_negocio: roundMoney(totalNegocio),
		total_profissionais: roundMoney(totalProfissionais),
		quantidade_atendimentos_pagos: rows.length,
		resumo_por_profissional: resumoPorProfissional,
		resumo_por_forma_pagamento: resumoPorFormaPagamento,
		resumo_produtos: resumoProdutos,
	};
}

function buildProfissionalSummary(rows: any[], fallbackProfissional: any) {
	const [summary] = buildSummaryByProfissional(rows);
	if (summary) {
		return {
			...summary,
			resumo_por_forma_pagamento: buildSummaryByPaymentMethod(rows),
			resumo_produtos: buildProductSummary(rows),
		};
	}

	return {
		...createBucket({
			profissionalId: fallbackProfissional.id,
			nome: fallbackProfissional.name || fallbackProfissional.nome,
			comissaoPercent: fallbackProfissional.comissao_percent,
		}),
		resumo_por_forma_pagamento: [],
		resumo_produtos: buildProductSummary(rows),
	};
}

export async function getSummary(query: Record<string, any> = {}, user: any) {
	assertNegocioContext(user);

	const requestedProfissionalId = query.profissional_id;
	let targetProfissionalId = requestedProfissionalId || null;
	let fallbackProfissional: any = null;

	if (isAdmin(user)) {
		if (targetProfissionalId) {
			await assertProfissionalBelongsToShop(targetProfissionalId, user.negocio_id);
		}
	} else {
		assertProfissionalContext(user);
		if (targetProfissionalId && targetProfissionalId !== user.profissional_id) {
			throw new AppError(
				403,
				"FINANCIAL_FORBIDDEN",
				"Voce nao pode consultar financeiro de outro profissional.",
			);
		}
		targetProfissionalId = user.profissional_id;
		fallbackProfissional = await assertProfissionalBelongsToShop(
			user.profissional_id,
			user.negocio_id,
		);
	}

	const filters = {
		negocioId: user.negocio_id,
		profissionalId: targetProfissionalId,
		startDate: query.start_date,
		endDate: query.end_date,
	};
	const [appointmentRows, manualReceivableRows] = await Promise.all([
		FinancialRepository.findPaidAppointments(filters),
		Object.prototype.hasOwnProperty.call(
			FinancialRepository,
			"findPaidManualReceivables",
		) ?
			FinancialRepository.findPaidManualReceivables(filters)
		: 	Promise.resolve([]),
	]);
	const rows = [...appointmentRows, ...manualReceivableRows];

	if (isAdmin(user)) {
		return buildAdminSummary(rows);
	}

	return buildProfissionalSummary(rows, fallbackProfissional);
}

if (typeof module !== "undefined" && module.exports) { module.exports = {
	getSummary,
}; }
export default {
	getSummary,
};
