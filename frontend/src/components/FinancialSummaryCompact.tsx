import { useState } from "react";
import { useTerms } from "@/context/TermsContext";
import { formatCurrency } from "@/lib/store";

function getAdminRows(summary: any) {
	return summary?.resumo_por_profissional || [];
}

interface FinancialSummaryCompactProps {
	summary: any;
	isLoading?: boolean;
	showBreakdown?: boolean;
}

export function FinancialSummaryCompact({
	summary,
	isLoading = false,
	showBreakdown = false,
}: FinancialSummaryCompactProps) {
	const { profissional: termoProfissional } = useTerms();
	const [expanded, setExpanded] = useState(false);

	const isAdmin = summary?.type === "admin";
	const total = isAdmin ? summary?.total_pago_geral : summary?.total_pago;
	const totalTaxas = summary?.total_taxas || 0;
	const totalLiquido = summary?.total_liquido ?? total;
	const negocio = summary?.total_negocio ?? summary?.parte_negocio;
	const profissionais = summary?.total_profissionais ?? summary?.parte_profissional;
	const count =
		summary?.quantidade_atendimentos_pagos ??
		summary?.quantidade_atendimentos ??
		0;
	const rows = getAdminRows(summary);

	return (
		<div className="px-4 py-3">
			<div className="rounded-lg border border-border bg-card p-3">
				{isLoading && (
					<p className="mb-2 font-mono-ui text-[9px] uppercase text-foreground-faint">
						Atualizando financeiro...
					</p>
				)}
				<div className="grid grid-cols-[1fr_auto] gap-3 md:grid-cols-[1fr_180px]">
					<div className="min-w-0 rounded-md bg-background-deep px-3 py-2">
						<p className="font-mono-ui text-[10px] uppercase text-foreground-faint">
							Bruto pago
						</p>
						<p className="mt-1 font-value text-2xl leading-none text-paid">
							{formatCurrency(total)}
						</p>
					</div>
					<div className="rounded-md bg-background-deep px-3 py-2 text-right">
						<p className="font-mono-ui text-[10px] uppercase text-foreground-faint">
							Atendimentos
						</p>
						<p className="mt-1 font-value text-2xl leading-none text-foreground">
							{count}
						</p>
					</div>
				</div>

				{showBreakdown && (
					<div className="mt-2 grid grid-cols-2 gap-2">
						<div className="rounded-md bg-background-deep px-3 py-2">
							<p className="font-mono-ui text-[10px] text-foreground-faint">
								Taxas
							</p>
							<p className="font-value text-base text-fiado">
								{formatCurrency(totalTaxas)}
							</p>
						</div>
						<div className="rounded-md bg-background-deep px-3 py-2">
							<p className="font-mono-ui text-[10px] text-foreground-faint">
								Liquido
							</p>
							<p className="font-value text-base text-paid">
								{formatCurrency(totalLiquido)}
							</p>
						</div>
						<div className="rounded-md bg-background-deep px-3 py-2">
							<p className="font-mono-ui text-[10px] text-foreground-faint">
								Negócio
							</p>
							<p className="font-value text-base text-foreground">
								{formatCurrency(negocio)}
							</p>
						</div>
						<div className="rounded-md bg-background-deep px-3 py-2">
							<p className="font-mono-ui text-[10px] text-foreground-faint">
								{isAdmin ? "Equipe" : "Sua comissão"}
							</p>
							<p className="font-value text-base text-foreground">
								{formatCurrency(profissionais)}
							</p>
						</div>
					</div>
				)}

				{isAdmin && showBreakdown && rows.length > 0 && (
					<div className="mt-3">
						<button
							type="button"
							onClick={() => setExpanded((prev) => !prev)}
							className="rounded-md border border-border px-3 py-2 font-mono-ui text-[10px] text-foreground-faint transition-colors hover:bg-secondary hover:text-foreground">
							{expanded ? "Fechar equipe" : `Ver por ${termoProfissional.singular.toLowerCase()}`}
						</button>

						{expanded && (
							<div className="mt-3 space-y-2">
								{rows.map((row: any) => (
									<div
										key={row.profissional_id || row.nome}
										className="rounded-lg border border-border bg-background-deep p-3">
										<div className="flex items-center justify-between gap-2">
											<p className="truncate font-client text-sm text-foreground">
												{row.nome}
											</p>
											<p className="font-mono-ui text-[10px] text-foreground-faint">
												{row.comissao_percent}% · {row.quantidade_atendimentos}
											</p>
										</div>
										<div className="mt-2 grid grid-cols-3 gap-2 text-[11px] text-foreground-faint">
											<span>Liq. {formatCurrency(row.total_liquido)}</span>
											<span>{termoProfissional.singular} {formatCurrency(row.parte_profissional)}</span>
											<span>Loja {formatCurrency(row.parte_negocio)}</span>
										</div>
									</div>
								))}
							</div>
						)}
					</div>
				)}
			</div>
		</div>
	);
}
