import { useEffect, useState } from "react";
import { useFocusTrap } from "@/lib/useFocusTrap";
import { formatCurrency, formatDayKey } from "@/lib/store";

export function PaymentQuickSheet({
	appointment,
	methods,
	isLoading,
	isSaving,
	onClose,
	onConfirm,
}: any) {
	const availableMethods = methods.filter((method: any) => method.code !== "fiado");
	const initialMethod =
		availableMethods.find((method: any) => method.id === appointment.payment_method_id) ||
		availableMethods.find((method: any) => method.code === "pix") ||
		availableMethods[0] ||
		null;
	const [selectedMethodId, setSelectedMethodId] = useState(
		initialMethod?.id || "",
	);
	const [paymentDate, setPaymentDate] = useState(formatDayKey(new Date()));
	const selectedMethod =
		availableMethods.find((method: any) => method.id === selectedMethodId) ||
		initialMethod;
	const gross = Number(appointment.value || 0);
	const feePercent = Number(selectedMethod?.fee_percent || 0);
	const feeValue =
		Math.round(((gross * feePercent) / 100 + Number.EPSILON) * 100) / 100;
	const netValue =
		Math.round((Math.max(gross - feeValue, 0) + Number.EPSILON) * 100) / 100;

	const containerRef = useFocusTrap(onClose);

	useEffect(() => {
		setSelectedMethodId(initialMethod?.id || "");
		setPaymentDate(formatDayKey(new Date()));
	}, [appointment.id, initialMethod?.id]);

	return (
		<div
			className="fixed inset-0 z-[110] flex items-end justify-center bg-black/70 backdrop-blur-sm"
			onClick={onClose}>
			<div
				ref={containerRef}
				tabIndex={-1}
				className="w-full max-w-[480px] rounded-t-lg border-x border-t border-border bg-background p-4 shadow-[0_-20px_80px_rgba(0,0,0,0.45)] outline-none"
				onClick={(event) => event.stopPropagation()}>
				<div className="flex items-start justify-between gap-3">
					<div className="min-w-0">
						<p className="font-client text-xs font-semibold text-paid">
							Receber atendimento
						</p>
						<h2 className="mt-1 truncate font-logo text-lg text-foreground">
							{appointment.client_name}
						</h2>
						<p className="mt-1 font-client text-sm text-foreground-faint">
							{formatCurrency(gross)} · {appointment.time_slot}
						</p>
					</div>
					<button
						type="button"
						onClick={onClose}
						disabled={isSaving}
						className="h-11 w-11 flex items-center justify-center text-lg shrink-0 rounded-md border border-border bg-card text-foreground-faint">
						×
					</button>
				</div>

				{isLoading && availableMethods.length === 0 ?
					<p className="mt-4 rounded-md border border-border bg-card px-3 py-3 font-client text-xs text-foreground-faint">
						Carregando formas...
					</p>
				:	<>
						<div className="mt-4 grid grid-cols-2 gap-2">
							{availableMethods.map((method: any, index: number) => {
								const isActive = method.id === selectedMethod?.id;
								const fillsLastRow =
									availableMethods.length % 2 === 1 &&
									index === availableMethods.length - 1;
								return (
									<button
										key={method.id}
										type="button"
										onClick={() => setSelectedMethodId(method.id)}
										disabled={isSaving}
										className={`min-h-[58px] rounded-lg border px-3 py-2 text-left transition-colors ${
											isActive ?
												"border-paid/50 bg-paid/15 text-foreground"
											:	"border-border bg-card text-foreground-faint hover:border-paid/30"
										} ${fillsLastRow ? "col-span-2" : ""}`}>
										<span className="block truncate font-client text-sm font-semibold">
											{method.name}
										</span>
										<span className="mt-1 block font-mono-ui text-[10px]">
											{Number(method.fee_percent || 0).toFixed(2)}% taxa
										</span>
									</button>
								);
							})}
						</div>

						<div className="mt-4 grid grid-cols-3 gap-2">
							<div className="rounded-md bg-background-deep px-3 py-2">
								<p className="font-client text-[10px] font-semibold text-foreground-faint">
									Bruto
								</p>
								<p className="mt-1 font-value text-base text-foreground">
									{formatCurrency(gross)}
								</p>
							</div>
							<div className="rounded-md bg-background-deep px-3 py-2">
								<p className="font-client text-[10px] font-semibold text-foreground-faint">
									Taxa
								</p>
								<p className="mt-1 font-value text-base text-fiado">
									{formatCurrency(feeValue)}
								</p>
							</div>
							<div className="rounded-md bg-background-deep px-3 py-2">
								<p className="font-client text-[10px] font-semibold text-foreground-faint">
									Líquido
								</p>
								<p className="mt-1 font-value text-base text-paid">
									{formatCurrency(netValue)}
								</p>
							</div>
						</div>
						<label className="mt-3 block">
							<span className="mb-1 block font-client text-xs font-semibold text-foreground-faint">
								Data do pagamento
							</span>
							<input
								type="date"
								value={paymentDate}
								onChange={(event) => setPaymentDate(event.target.value)}
								className="w-full rounded-md border border-border bg-secondary px-3 py-3 text-sm text-foreground"
								disabled={isSaving}
							/>
						</label>

						<button
							type="button"
							onClick={() => selectedMethod && onConfirm(selectedMethod, paymentDate)}
							disabled={isSaving || !selectedMethod}
							className="mt-4 w-full rounded-lg bg-paid px-4 py-3 font-client text-xs font-bold uppercase text-primary-foreground transition-transform active:scale-[0.99] disabled:opacity-60">
							{isSaving ? "Salvando..." : "Confirmar pagamento"}
						</button>
					</>
				}
			</div>
		</div>
	);
}
