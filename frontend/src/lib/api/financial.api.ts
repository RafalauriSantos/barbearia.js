import { apiClient } from "./client";

function normalizeNumber(value: any): number {
	return Number(value || 0);
}

export interface ProfissionalSummary {
	profissional_id: string;
	nome: string;
	total_pago: number;
	total_taxas: number;
	total_liquido: number;
	comissao_percent: number;
	parte_profissional: number;
	parte_negocio: number;
	quantidade_atendimentos: number;
}

export interface PaymentMethodSummary {
	forma_pagamento_id: string | null;
	codigo: string;
	nome: string;
	total_pago: number;
	total_taxas: number;
	total_liquido: number;
	quantidade_atendimentos: number;
}

export interface ProductFinancialRow {
	produto_id: string | null;
	nome: string;
	tipo_compra: string;
	fornecedor: string;
	quantidade: number;
	total_vendido: number;
	total_custo: number;
	total_lucro: number;
	fornecedor_pagar: number;
	comissao_profissional: number;
	lucro_negocio: number;
}

export interface SupplierFinancialRow {
	fornecedor: string;
	quantidade: number;
	total_vendido: number;
	total_custo: number;
	total_lucro: number;
	fornecedor_pagar: number;
}

export interface ProductSummary {
	quantidade: number;
	total_vendido: number;
	total_custo: number;
	total_lucro: number;
	total_fornecedor_pagar: number;
	total_comissao_profissionais: number;
	total_lucro_negocio: number;
	resumo_por_produto: ProductFinancialRow[];
	resumo_por_fornecedor: SupplierFinancialRow[];
}

export interface FinancialSummaryResult {
	type: "admin" | "profissional";
	total_pago_geral?: number;
	total_taxas?: number;
	total_liquido?: number;
	total_negocio?: number;
	total_profissionais?: number;
	quantidade_atendimentos_pagos?: number;
	resumo_por_profissional?: ProfissionalSummary[];
	resumo_por_forma_pagamento: PaymentMethodSummary[];
	resumo_produtos: ProductSummary;
	[key: string]: any;
}

function normalizeProfissionalSummary(raw: any): ProfissionalSummary {
	return {
		profissional_id: raw.profissional_id,
		nome: raw.nome || raw.name || "",
		total_pago: normalizeNumber(raw.total_pago),
		total_taxas: normalizeNumber(raw.total_taxas),
		total_liquido: normalizeNumber(raw.total_liquido || raw.total_pago),
		comissao_percent: normalizeNumber(raw.comissao_percent),
		parte_profissional: normalizeNumber(raw.parte_profissional),
		parte_negocio: normalizeNumber(raw.parte_negocio),
		quantidade_atendimentos: Number(raw.quantidade_atendimentos || 0),
	};
}

function normalizePaymentMethodSummary(raw: any): PaymentMethodSummary {
	return {
		forma_pagamento_id: raw.forma_pagamento_id || null,
		codigo: raw.codigo || "sem_forma",
		nome: raw.nome || "Sem forma",
		total_pago: normalizeNumber(raw.total_pago),
		total_taxas: normalizeNumber(raw.total_taxas),
		total_liquido: normalizeNumber(raw.total_liquido || raw.total_pago),
		quantidade_atendimentos: Number(raw.quantidade_atendimentos || 0),
	};
}

function normalizeProductFinancialRow(raw: any): ProductFinancialRow {
	return {
		produto_id: raw.produto_id || null,
		nome: raw.nome || "Produto",
		tipo_compra: raw.tipo_compra || "avista",
		fornecedor: raw.fornecedor || "Sem fornecedor",
		quantidade: Number(raw.quantidade || 0),
		total_vendido: normalizeNumber(raw.total_vendido),
		total_custo: normalizeNumber(raw.total_custo),
		total_lucro: normalizeNumber(raw.total_lucro),
		fornecedor_pagar: normalizeNumber(raw.fornecedor_pagar),
		comissao_profissional: normalizeNumber(raw.comissao_profissional),
		lucro_negocio: normalizeNumber(raw.lucro_negocio),
	};
}

function normalizeSupplierFinancialRow(raw: any): SupplierFinancialRow {
	return {
		fornecedor: raw.fornecedor || "Sem fornecedor",
		quantidade: Number(raw.quantidade || 0),
		total_vendido: normalizeNumber(raw.total_vendido),
		total_custo: normalizeNumber(raw.total_custo),
		total_lucro: normalizeNumber(raw.total_lucro),
		fornecedor_pagar: normalizeNumber(raw.fornecedor_pagar),
	};
}

function normalizeProductSummary(raw: any = {}): ProductSummary {
	return {
		quantidade: Number(raw.quantidade || 0),
		total_vendido: normalizeNumber(raw.total_vendido),
		total_custo: normalizeNumber(raw.total_custo),
		total_lucro: normalizeNumber(raw.total_lucro),
		total_fornecedor_pagar: normalizeNumber(raw.total_fornecedor_pagar),
		total_comissao_profissionais: normalizeNumber(
			raw.total_comissao_profissionais,
		),
		total_lucro_negocio: normalizeNumber(raw.total_lucro_negocio),
		resumo_por_produto: Array.isArray(raw.resumo_por_produto) ?
			raw.resumo_por_produto.map(normalizeProductFinancialRow)
		:	[],
		resumo_por_fornecedor: Array.isArray(raw.resumo_por_fornecedor) ?
			raw.resumo_por_fornecedor.map(normalizeSupplierFinancialRow)
		:	[],
	};
}

export function normalizeFinancialSummary(raw: any): FinancialSummaryResult {
	const paymentMethods = Array.isArray(raw.resumo_por_forma_pagamento) ?
		raw.resumo_por_forma_pagamento.map(normalizePaymentMethodSummary)
	:	[];
	const productSummary = normalizeProductSummary(raw.resumo_produtos);

	if (Array.isArray(raw.resumo_por_profissional)) {
		return {
			type: "admin",
			total_pago_geral: normalizeNumber(raw.total_pago_geral),
			total_taxas: normalizeNumber(raw.total_taxas),
			total_liquido: normalizeNumber(
				raw.total_liquido || raw.total_pago_geral,
			),
			total_negocio: normalizeNumber(raw.total_negocio),
			total_profissionais: normalizeNumber(raw.total_profissionais),
			quantidade_atendimentos_pagos: Number(
				raw.quantidade_atendimentos_pagos || 0,
			),
			resumo_por_profissional: raw.resumo_por_profissional.map(normalizeProfissionalSummary),
			resumo_por_forma_pagamento: paymentMethods,
			resumo_produtos: productSummary,
		};
	}

	return {
		type: "profissional",
		...normalizeProfissionalSummary(raw),
		resumo_por_forma_pagamento: paymentMethods,
		resumo_produtos: productSummary,
	};
}

export async function getFinancialSummary(params: Record<string, any> = {}): Promise<FinancialSummaryResult> {
	const response = await apiClient.get("/financial/summary", { params });
	return normalizeFinancialSummary(response.data);
}
