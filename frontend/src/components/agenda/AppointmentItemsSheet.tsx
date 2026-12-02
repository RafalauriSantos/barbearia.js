import { useRef } from "react";
import { useFocusTrap } from "@/lib/useFocusTrap";
import { LoadingCard, Notice } from "@/components/ScreenPrimitives";
import { formatCurrency } from "@/lib/store";
import { formatFiadoLabel, getAppointmentSummary } from "@/lib/agenda/atendimento";

export function AppointmentItemsSheet({
	appointment,
	draft,
	draftTotal,
	itemError,
	isSaving,
	services,
	products,
	isLoadingCatalog,
	onClose,
	onUseItemsTotal,
	onUpdateQuantity,
	onRemoveItem,
	onAddItem,
	onOpenDetails,
	onRemoveAppointment,
	onSave,
}: any) {
	const containerRef = useFocusTrap(onClose);
	// Num toque, o navegador manda um clique para o que está sob o dedo logo depois de o painel abrir,
	// e esse clique cai neste fundo. shortcut: ignora cliques no fundo por 400 ms, troque por abrir o painel no click.
	const abertoEm = useRef(Date.now());

	return (
			<div
				className="fixed inset-0 z-[100] flex items-end justify-center bg-black/70 px-0 backdrop-blur-sm"
				onClick={() => {
					if (Date.now() - abertoEm.current > 400) onClose();
				}}>
				<div
					ref={containerRef}
					tabIndex={-1}
					className="w-full max-w-[480px] rounded-t-lg border-x border-t border-border bg-background p-4 outline-none"
					onClick={(event) => event.stopPropagation()}>
					<p className="font-client text-xs font-semibold text-foreground-faint">
						{appointment.time_slot}
					</p>
					<h2 className="mt-1 truncate font-logo text-lg text-foreground">
						{appointment.client_name}
					</h2>
					<p className="mt-2 font-client text-sm text-foreground-faint">
						{getAppointmentSummary(appointment)} ·{" "}
						{formatCurrency(Number(appointment.value || 0))}
						{(
							appointment.status === "fiado" &&
							appointment.prazo_date
						) ?
							` · Fiado ate ${formatFiadoLabel(appointment.prazo_date)}`
						:	""}
					</p>
					<div className="mt-4 space-y-3">
						{itemError && <Notice tone="error">{itemError}</Notice>}
						<div className="rounded-md border border-border bg-card px-3 py-3">
							<p className="font-client text-xs font-semibold text-foreground-faint">
								Itens do atendimento
							</p>
							{(
								draft.services.length === 0 &&
								draft.products.length === 0
							) ?
								<p className="mt-2 font-client text-xs text-foreground-faint">
									Sem itens adicionados.
								</p>
							:	<div className="mt-2 space-y-2">
									{draft.services.map((item: any) => (
										<div
											key={`service-${item.id}`}
											className="flex items-center gap-2 rounded-md border border-border bg-background-deep px-2 py-2">
											<span className="min-w-0 flex-1 truncate font-mono-ui text-[10px] text-foreground">
												{item.name}
											</span>
											<input
												type="number"
												min="1"
												value={item.quantity}
												onChange={(event) =>
													onUpdateQuantity(
														"services",
														item.id,
														Math.max(1, Number(event.target.value || 1)),
													)
												}
												className="w-16 rounded-md border border-border bg-secondary px-2 py-1 text-xs text-foreground"
											/>
											<button
												type="button"
												onClick={() => onRemoveItem("services", item.id)}
												className="rounded-md border border-overdue/40 bg-overdue/10 px-2 py-1 font-mono-ui text-[9px] text-overdue">
												remover
											</button>
										</div>
									))}
									{draft.products.map((item: any) => (
										<div
											key={`product-${item.id}`}
											className="flex items-center gap-2 rounded-md border border-border bg-background-deep px-2 py-2">
											<span className="min-w-0 flex-1 truncate font-mono-ui text-[10px] text-foreground">
												{item.name}
											</span>
											<input
												type="number"
												min="1"
												value={item.quantity}
												onChange={(event) =>
													onUpdateQuantity(
														"products",
														item.id,
														Math.max(1, Number(event.target.value || 1)),
													)
												}
												className="w-16 rounded-md border border-border bg-secondary px-2 py-1 text-xs text-foreground"
											/>
											<button
												type="button"
												onClick={() => onRemoveItem("products", item.id)}
												className="rounded-md border border-overdue/40 bg-overdue/10 px-2 py-1 font-mono-ui text-[9px] text-overdue">
												remover
											</button>
										</div>
									))}
								</div>
							}
							<div className="mt-3 flex flex-wrap items-center gap-2">
								<span className="font-client text-xs text-foreground-faint">
									Total itens: {formatCurrency(draftTotal)}
								</span>
								<button
									type="button"
									onClick={() => onUseItemsTotal()}
									className="rounded-md border border-border px-2 py-1 font-client text-xs text-foreground-faint">
									Usar total dos itens
								</button>
							</div>
						</div>

						<div className="rounded-md border border-border bg-card px-3 py-3">
							<p className="font-client text-xs font-semibold text-foreground-faint">
								Adicionar itens
							</p>
							{isLoadingCatalog ?
								<LoadingCard label="Carregando catálogo" rows={2} />
							:	<div className="mt-2 space-y-3">
									<div>
										<p className="mb-2 font-client text-[10px] font-semibold text-foreground-faint">
											Serviços
										</p>
										{services.length === 0 ?
											<p className="font-client text-xs text-foreground-faint">
												Nenhum serviço cadastrado.
											</p>
										:	<div className="flex flex-wrap gap-2">
												{services.map((service: any) => (
													<button
														key={service.id}
														type="button"
														onClick={() => onAddItem("services", service)}
														className="rounded-md border border-border bg-secondary px-2 py-1.5 font-mono-ui text-[10px] text-foreground">
														{service.name} · {formatCurrency(service.price)}
													</button>
												))}
											</div>
										}
									</div>
									<div>
										<p className="mb-2 font-client text-[10px] font-semibold text-foreground-faint">
											Produtos
										</p>
										{products.length === 0 ?
											<p className="font-client text-xs text-foreground-faint">
												Nenhum produto cadastrado.
											</p>
										:	<div className="flex flex-wrap gap-2">
												{products.map((product: any) => (
													<button
														key={product.id}
														type="button"
														onClick={() => onAddItem("products", product)}
														className="rounded-md border border-border bg-secondary px-2 py-1.5 font-mono-ui text-[10px] text-foreground">
														{product.name} · {formatCurrency(product.price)}
													</button>
												))}
											</div>
										}
									</div>
								</div>
							}
						</div>

						<div className="grid grid-cols-2 gap-2">
							<button
								type="button"
								onClick={() => onOpenDetails(appointment)}
								className="rounded-md border border-border bg-card px-4 py-3 font-mono-ui text-xs text-foreground">
								Ver detalhes
							</button>
							<button
								type="button"
								onClick={() => onRemoveAppointment(appointment)}
								className="rounded-md border border-overdue/40 bg-overdue/10 px-4 py-3 font-mono-ui text-xs text-overdue">
								Remover
							</button>
						</div>
						<button
							type="button"
							onClick={onSave}
							disabled={isSaving}
							className="w-full rounded-md bg-foreground px-4 py-3 font-mono-ui text-xs text-primary-foreground disabled:opacity-60">
							{isSaving ? "Salvando..." : "Salvar itens"}
						</button>
					</div>
				</div>
			</div>
	);
}
