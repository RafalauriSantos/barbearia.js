import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BaseModal } from "@/components/BaseModal";
import { BottomNav } from "@/components/BottomNav";
import { useTerms } from "@/context/TermsContext";

function Sheet({ title, eyebrow, onClose, children }: { title: string; eyebrow?: string; onClose: () => void; children: React.ReactNode }) {
	return (
		<BaseModal title={title} eyebrow={eyebrow} onClose={onClose} variant="bottom-sheet">
			{children}
		</BaseModal>
	);
}
import { AppointmentDialog } from "@/components/AppointmentDialog";
import {
	EmptyState,
	IconButton,
	LoadingCard,
	Notice,
	ScreenHeader,
} from "@/components/ScreenPrimitives";
import {
	addFixedClient,
	addFixedClientUso,
	addWaitlistEntry,
	deleteFixedClient,
	deleteFixedClientUso,
	deleteWaitlistEntry,
	formatCurrency,
	formatDayKey,
	getCachedFixedClients,
	getCachedPaymentMethods,
	getCachedWaitlist,
	loadFixedClients,
	loadPaymentMethods,
	loadWaitlist,
	saveFixedClient,
	saveFixedClientUso,
	saveWaitlistEntry,
} from "@/lib/store";
import {
	parseMoneyInput,
	validateMoney,
	validateRequiredText,
} from "@/lib/validation";

const emptyClientForm = {
	name: "",
	phone: "",
	interval_days: "7",
	preferred_time: "17:30",
	package_total_cuts: "4",
	notes: "",
};

const emptyUsoForm = {
	date: formatDayKey(new Date()),
	time: "09:00",
	value: "",
	status: "normal",
	payment_method_id: "",
	payment_date: formatDayKey(new Date()),
	due_date: "",
	notes: "",
};

const emptyWaitForm = {
	name: "",
	phone: "",
	preference: "",
	notes: "",
};

function formatShortDate(dayKey?: string | null) {
	if (!dayKey) return "Sem data";
	const [year, month, day] = String(dayKey).split("-");
	return `${day}/${month}/${year}`;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
	return (
		<label className="block">
			<span className="mb-1 block font-client text-xs font-semibold text-foreground-faint">
				{label}
			</span>
			{children}
		</label>
	);
}

function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
	return (
		<input
			{...props}
			className="w-full rounded-md border border-border bg-secondary px-3 py-3 text-sm text-foreground outline-none focus:border-foreground/40 disabled:opacity-60"
		/>
	);
}

function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
	return (
		<textarea
			{...props}
			rows={3}
			className="w-full resize-none rounded-md border border-border bg-secondary px-3 py-3 text-sm text-foreground outline-none focus:border-foreground/40 disabled:opacity-60"
		/>
	);
}

function FixedClientCard({
	client,
	onAddUso,
	onEdit,
	onReceiveUso,
	onDeleteUso,
	onRemoveClient,
	onSchedule,
	isSubmitting,
}: any) {
	const { atendimento: termoAtendimento } = useTerms();
	const totalCuts = Number(client.package_total_cuts || 0);
	const progress =
		totalCuts > 0 ?
			Math.min(100, (Number(client.cuts_count || 0) / totalCuts) * 100)
		:	0;
	const latestCuts = (client.cuts || []).slice(0, 4);

	return (
		<div className="rounded-lg border border-border bg-card p-4">
			<div className="flex items-start justify-between gap-3">
				<div className="min-w-0">
					<p className="truncate font-client text-lg leading-tight text-foreground">
						{client.name}
					</p>
					<p className="mt-1 truncate font-mono-ui text-[10px] text-foreground-faint">
						{client.phone || "Sem telefone"} • {
							Number(client.interval_days) === 7 ? "Toda semana"
							: Number(client.interval_days) === 14 || Number(client.interval_days) === 15 ? "A cada 15 dias"
							: `A cada ${client.interval_days} dias`
						}{client.preferred_time ? ` às ${client.preferred_time}` : ""}
					</p>
					{client.profissional_name && (
						<p className="mt-1 truncate font-client text-[10px] font-semibold text-paid">
							{client.profissional_name}
						</p>
					)}
				</div>
				<button
					type="button"
					onClick={() => onAddUso(client)}
					disabled={isSubmitting}
					className="shrink-0 rounded-md bg-foreground px-4 py-2 min-h-11 flex items-center justify-center font-client text-xs font-bold text-primary-foreground disabled:opacity-60">
					{termoAtendimento.singular}
				</button>
			</div>

			<div className="mt-4 grid grid-cols-3 gap-2">
				<div className="rounded-md bg-background-deep p-2">
					<p className="font-client text-[10px] font-semibold text-foreground-faint">
						Pacote
					</p>
					<p className="mt-1 font-value text-lg text-foreground">
						{client.cuts_count}/{totalCuts || "-"}
					</p>
				</div>
				<div className="rounded-md bg-background-deep p-2">
					<p className="font-client text-[10px] font-semibold text-foreground-faint">
						A receber
					</p>
					<p className="mt-1 font-value text-lg text-fiado">
						{formatCurrency(client.payment_due_value)}
					</p>
				</div>
				<div className="rounded-md bg-background-deep p-2">
					<p className="font-client text-[10px] font-semibold text-foreground-faint">
						Próximo
					</p>
					<p className="mt-1 font-value text-lg text-foreground">
						{client.next_appointment ?
							`${formatShortDate(client.next_appointment.date)} ${client.next_appointment.time}`
						: client.next_due_date ?
							formatShortDate(client.next_due_date)
						: 	"-"}
					</p>
				</div>
			</div>

			{totalCuts > 0 && (
				<div className="mt-3 h-2 rounded-full bg-background-deep">
					<div
						className="h-full rounded-full bg-paid"
						style={{ width: `${progress}%` }}
					/>
				</div>
			)}

			<div className="mt-4 space-y-2">
				{latestCuts.length === 0 ?
					<p className="rounded-md border border-dashed border-border px-3 py-3 font-client text-sm text-foreground-faint">
						Nenhum registro ainda.
					</p>
				:	latestCuts.map((cut: any) => (
						<div
							key={cut.id}
							className="flex items-center justify-between gap-2 rounded-md border border-border bg-background px-3 py-2">
							<div className="min-w-0">
								<p className="font-mono-ui text-[10px] text-foreground">
									{formatShortDate(cut.date)}
								</p>
								<p className="font-client text-sm text-foreground-faint">
									{formatCurrency(cut.value)} • {cut.paid ? "pago" : cut.status === "fiado" ? "fiado" : "pendente"}
								</p>
							</div>
							<div className="flex shrink-0 gap-1">
								<button
									type="button"
									onClick={() => onReceiveUso(client, cut)}
									disabled={isSubmitting || cut.paid}
									className={`rounded-md border px-2 py-2 font-mono-ui text-[9px] ${
										cut.paid ?
											"border-border text-foreground-faint"
										:	"border-paid/40 bg-paid/10 text-paid"
									}`}>
									{cut.paid ? "Pago" : "Receber"}
								</button>
								<button
									type="button"
									onClick={() => onDeleteUso(client, cut)}
									disabled={isSubmitting}
									className="rounded-md border border-overdue/30 px-2 py-2 font-mono-ui text-[9px] text-overdue">
									Excluir
								</button>
							</div>
						</div>
					))
				}
			</div>

			<div className="mt-4 flex gap-2">
				<button
					type="button"
					onClick={() => onSchedule(client)}
					disabled={isSubmitting}
					className="flex-1 rounded-md bg-paid px-3 py-2 font-mono-ui text-[10px] text-primary-foreground disabled:opacity-60">
					{client.next_appointment ? "Adiar / Remanejar" : "Agendar próximo"}
				</button>
				<button
					type="button"
					onClick={() => onEdit(client)}
					disabled={isSubmitting}
					className="flex-1 rounded-md border border-border px-3 py-2 font-mono-ui text-[10px] text-foreground-faint">
					Editar
				</button>
				<button
					type="button"
					onClick={() => onRemoveClient(client)}
					disabled={isSubmitting}
					className="rounded-md border border-overdue/30 px-3 py-2 font-mono-ui text-[10px] text-overdue">
					Remover
				</button>
			</div>
		</div>
	);
}

export default function ClientsPage() {
	const { atendimento: termoAtendimento } = useTerms();
	const atendimentoLower = termoAtendimento.singular.toLowerCase();
	const cachedFixed = getCachedFixedClients();
	const cachedWaitlist = getCachedWaitlist();
	const cachedPaymentMethods = getCachedPaymentMethods();
	const [activeTab, setActiveTab] = useState("fixed");
	const [clients, setClients] = useState<any[]>(cachedFixed || []);
	const [waitlist, setWaitlist] = useState<any[]>(cachedWaitlist || []);
	const [isLoading, setIsLoading] = useState(!cachedFixed || !cachedWaitlist);
	const [isRefreshing, setIsRefreshing] = useState(false);
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [errorMessage, setErrorMessage] = useState("");
	const [formError, setFormError] = useState("");
	const [clientForm, setClientForm] = useState(emptyClientForm);
	const [usoForm, setUsoForm] = useState(emptyUsoForm);
	const [paymentMethods, setPaymentMethods] = useState<any[]>(cachedPaymentMethods || []);
	const [waitForm, setWaitForm] = useState(emptyWaitForm);
	const [editingClientId, setEditingClientId] = useState<string | null>(null);
	const [usoClient, setUsoClient] = useState<any>(null);
	const [editingUsoId, setEditingUsoId] = useState<string | null>(null);
	const [scheduleClient, setScheduleClient] = useState<any>(null);
	const [showClientSheet, setShowClientSheet] = useState(false);
	const [showWaitSheet, setShowWaitSheet] = useState(false);
	const hasLoadedRef = useRef(Boolean(cachedFixed && cachedWaitlist));

	const currentList = activeTab === "fixed" ? clients : waitlist;
	const actionLabel = activeTab === "fixed" ? "Novo fixo" : "Nova espera";

	const sortedClients = useMemo(() => {
		return [...clients].sort((first, second) => {
			const firstDue = first.next_due_date || "9999-12-31";
			const secondDue = second.next_due_date || "9999-12-31";
			return firstDue.localeCompare(secondDue);
		});
	}, [clients]);

	const reload = useCallback(async () => {
		const hasLoaded = hasLoadedRef.current;
		setIsLoading(!hasLoaded);
		setIsRefreshing(hasLoaded);
		setErrorMessage("");
		try {
			const [fixedList, waitingList, methods] = await Promise.all([
				loadFixedClients({ force: true }),
				loadWaitlist({ force: true }),
				loadPaymentMethods(),
			]);
			setClients(fixedList);
			setWaitlist(waitingList);
			setPaymentMethods(methods);
			hasLoadedRef.current = true;
		} catch (error: any) {
			setErrorMessage(error?.message || "Falha ao carregar clientes.");
			if (!hasLoaded) {
				setClients([]);
				setWaitlist([]);
			}
		} finally {
			setIsLoading(false);
			setIsRefreshing(false);
		}
	}, []);

	useEffect(() => {
		reload();
	}, [reload]);

	const closeSheets = useCallback(() => {
		setShowClientSheet(false);
		setShowWaitSheet(false);
		setUsoClient(null);
		setEditingUsoId(null);
		setScheduleClient(null);
		setEditingClientId(null);
		setClientForm(emptyClientForm);
		setUsoForm(emptyUsoForm);
		setWaitForm(emptyWaitForm);
		setFormError("");
	}, []);

	const openAction = () => {
		setFormError("");
		if (activeTab === "fixed") {
			setClientForm(emptyClientForm);
			setEditingClientId(null);
			setShowClientSheet(true);
		} else {
			setWaitForm(emptyWaitForm);
			setShowWaitSheet(true);
		}
	};

	const openEditClient = (client: any) => {
		setClientForm({
			name: client.name || "",
			phone: client.phone || "",
			interval_days: String(client.interval_days || 7),
			preferred_time: client.preferred_time || "17:30",
			package_total_cuts: String(client.package_total_cuts ?? 4),
			notes: client.notes || "",
		});
		setEditingClientId(client.id);
		setShowClientSheet(true);
		setFormError("");
	};

	const openUsoSheet = (client: any) => {
		const today = formatDayKey(new Date());
		setUsoClient(client);
		setEditingUsoId(null);
		setUsoForm({ ...emptyUsoForm, date: today, payment_date: today });
		setFormError("");
	};

	const openUsoPayment = (client: any, cut: any) => {
		setUsoClient(client);
		setEditingUsoId(cut.id);
		setUsoForm({
			date: cut.date,
			time: cut.time || "09:00",
			value: String(cut.value || ""),
			status: "paid",
			payment_method_id: cut.payment_method_id || "",
			payment_date: formatDayKey(new Date()),
			due_date: cut.due_date || "",
			notes: cut.notes || "",
		});
		setFormError("");
	};

	const handleClientSubmit = async (event: React.FormEvent) => {
		event.preventDefault();
		if (isSubmitting) return;

		const validationMessage =
			validateRequiredText(clientForm.name, "Nome do cliente", {
				minLength: 2,
				maxLength: 120,
			}) ||
			validateRequiredText(clientForm.interval_days, "Intervalo", {
				minLength: 1,
				maxLength: 3,
			}) ||
			validateRequiredText(clientForm.package_total_cuts, "Total do pacote", {
				minLength: 1,
				maxLength: 3,
			});
		if (validationMessage) {
			setFormError(validationMessage);
			return;
		}
		setIsSubmitting(true);
		setErrorMessage("");
		setFormError("");
		try {
			const payload = {
				name: clientForm.name.trim(),
				phone: clientForm.phone.trim(),
				notes: clientForm.notes.trim(),
				interval_days: Number(clientForm.interval_days || 7),
				preferred_time: clientForm.preferred_time || "17:30",
				package_total_cuts: Number(clientForm.package_total_cuts || 4),
			};
			if (editingClientId) {
				await saveFixedClient(editingClientId, payload);
			} else {
				await addFixedClient(payload);
			}
			closeSheets();
			await reload();
		} catch (error) {
			setErrorMessage((error as any)?.message || "Falha ao salvar cliente.");
		} finally {
			setIsSubmitting(false);
		}
	};

	const handleUsoSubmit = async (event: React.FormEvent) => {
		event.preventDefault();
		if (isSubmitting || !usoClient) return;

		const validationMessage =
			validateRequiredText(usoForm.date, "Data", {
				minLength: 10,
				maxLength: 10,
			}) ||
			validateMoney(usoForm.value || "0", "Valor", {
				min: 0,
				max: 99999.99,
			});
		if (validationMessage) {
			setFormError(validationMessage);
			return;
		}
		if (usoForm.status === "paid" && !usoForm.payment_method_id) {
			setFormError("Informe a forma de pagamento.");
			return;
		}
		if (usoForm.status === "fiado" && !usoForm.due_date) {
			setFormError("Informe a data para cobrar o fiado.");
			return;
		}

		setIsSubmitting(true);
		setErrorMessage("");
		setFormError("");
		try {
			const payload = {
				date: usoForm.date,
				time: usoForm.time,
				value: parseMoneyInput(usoForm.value || "0"),
				status: usoForm.status,
				payment_method_id:
					usoForm.status === "paid" ? usoForm.payment_method_id : null,
				payment_date:
					usoForm.status === "paid" ? usoForm.payment_date : null,
				due_date: usoForm.status === "fiado" ? usoForm.due_date : null,
				notes: usoForm.notes.trim(),
			};
			if (editingUsoId) {
				await saveFixedClientUso(usoClient.id, editingUsoId, payload);
			} else {
				await addFixedClientUso(usoClient.id, payload);
			}
			closeSheets();
			await reload();
		} catch (error) {
			setErrorMessage((error as any)?.message || `Falha ao registrar ${atendimentoLower}.`);
		} finally {
			setIsSubmitting(false);
		}
	};

	const handleWaitSubmit = async (event: React.FormEvent) => {
		event.preventDefault();
		if (isSubmitting) return;

		const validationMessage = validateRequiredText(waitForm.name, "Nome", {
			minLength: 2,
			maxLength: 120,
		});
		if (validationMessage) {
			setFormError(validationMessage);
			return;
		}

		setIsSubmitting(true);
		setErrorMessage("");
		setFormError("");
		try {
			await addWaitlistEntry({
				name: waitForm.name.trim(),
				phone: waitForm.phone.trim(),
				preference: waitForm.preference.trim(),
				notes: waitForm.notes.trim(),
			});
			closeSheets();
			await reload();
		} catch (error) {
			setErrorMessage((error as any)?.message || "Falha ao salvar lista de espera.");
		} finally {
			setIsSubmitting(false);
		}
	};

	const removeUso = async (client: any, cut: any) => {
		if (isSubmitting) return;
		if (!window.confirm("Excluir este registro do pacote?")) return;
		setIsSubmitting(true);
		setErrorMessage("");
		try {
			await deleteFixedClientUso(client.id, cut.id);
			await reload();
		} catch (error) {
			setErrorMessage((error as any)?.message || "Falha ao excluir registro.");
		} finally {
			setIsSubmitting(false);
		}
	};

	const removeClient = async (client: any) => {
		if (isSubmitting) return;
		if (!window.confirm(`Remover ${client.name} dos clientes fixos?`)) return;
		setIsSubmitting(true);
		setErrorMessage("");
		try {
			await deleteFixedClient(client.id);
			await reload();
		} catch (error) {
			setErrorMessage((error as any)?.message || "Falha ao remover cliente.");
		} finally {
			setIsSubmitting(false);
		}
	};

	const markWaitScheduled = async (entry: any) => {
		if (isSubmitting) return;
		setIsSubmitting(true);
		setErrorMessage("");
		try {
			await saveWaitlistEntry(entry.id, { status: "agendado" });
			await reload();
		} catch (error) {
			setErrorMessage((error as any)?.message || "Falha ao atualizar lista de espera.");
		} finally {
			setIsSubmitting(false);
		}
	};

	const removeWaitEntry = async (entry: any) => {
		if (isSubmitting) return;
		setIsSubmitting(true);
		setErrorMessage("");
		try {
			await deleteWaitlistEntry(entry.id);
			await reload();
		} catch (error) {
			setErrorMessage((error as any)?.message || "Falha ao remover da lista.");
		} finally {
			setIsSubmitting(false);
		}
	};

	return (
		<div className="app-shell flex flex-col overflow-hidden bg-background">
			<ScreenHeader
				eyebrow="Relacionamento"
				title="Clientes"
				action={
					<IconButton label={actionLabel} onClick={openAction} tone="primary">
						+
					</IconButton>
				}>
				<div className="mt-4 grid grid-cols-2 rounded-lg border border-border bg-background-deep p-1 md:max-w-[520px]">
					<button
						type="button"
						onClick={() => setActiveTab("fixed")}
						className={`rounded-md px-3 py-2 font-mono-ui text-[11px] ${
							activeTab === "fixed" ?
								"bg-card text-foreground shadow-sm"
							:	"text-foreground-faint"
						}`}>
						Fixos
					</button>
					<button
						type="button"
						onClick={() => setActiveTab("waitlist")}
						className={`rounded-md px-3 py-2 font-mono-ui text-[11px] ${
							activeTab === "waitlist" ?
								"bg-card text-foreground shadow-sm"
							:	"text-foreground-faint"
						}`}>
						Espera
					</button>
				</div>
			</ScreenHeader>

			<div className="min-h-0 flex-1 overflow-y-auto safe-bottom px-4 py-4">
				{errorMessage && (
					<div className="mb-3">
						<Notice tone="error" title="Erro">
							{errorMessage}
						</Notice>
					</div>
				)}

				{isRefreshing && (
					<p className="mb-3 rounded-md border border-border bg-card px-3 py-2 font-client text-xs text-foreground-faint">
						Atualizando clientes...
					</p>
				)}

				{isLoading ?
					<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
						<LoadingCard label="Carregando clientes" />
						<LoadingCard label="Carregando clientes" />
					</div>
				: currentList.length === 0 ?
					<EmptyState
						title={
							activeTab === "fixed" ?
								"Nenhum cliente fixo cadastrado"
							:	"Ninguem aguardando agendamento"
						}
						hint={
							activeTab === "fixed" ?
								"Cadastre quem corta sempre e controle pacote, datas e pagamento."
							:	"Use esta lista para nao perder quem pediu horario quando a agenda estava cheia."
						}
						action={
							<button
								type="button"
								onClick={openAction}
								className="rounded-md bg-foreground px-4 py-3 font-mono-ui text-sm text-primary-foreground">
								{actionLabel}
							</button>
						}
					/>
				: activeTab === "fixed" ?
					<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
						{sortedClients.map((client) => (
							<FixedClientCard
								key={client.id}
								client={client}
								onAddUso={openUsoSheet}
								onEdit={openEditClient}
								onReceiveUso={openUsoPayment}
								onDeleteUso={removeUso}
								onRemoveClient={removeClient}
								onSchedule={setScheduleClient}
								isSubmitting={isSubmitting}
							/>
						))}
					</div>
				:	<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
						{waitlist.map((entry) => (
							<div
								key={entry.id}
								className="rounded-lg border border-border bg-card p-4">
								<div className="flex items-start justify-between gap-3">
									<div className="min-w-0">
										<p className="truncate font-client text-lg text-foreground">
											{entry.name}
										</p>
										<p className="mt-1 truncate font-mono-ui text-[10px] text-foreground-faint">
											{entry.phone || "Sem telefone"}
										</p>
									</div>
								</div>
								{entry.preference && (
									<p className="mt-3 rounded-md bg-background-deep px-3 py-2 font-client text-sm text-foreground">
										{entry.preference}
									</p>
								)}
								{entry.notes && (
									<p className="mt-2 font-client text-sm text-foreground-faint">
										{entry.notes}
									</p>
								)}
								<div className="mt-4 flex gap-2">
									<button
										type="button"
										onClick={() => markWaitScheduled(entry)}
										disabled={isSubmitting}
										className="flex-1 rounded-md bg-paid px-3 py-2 font-mono-ui text-[10px] text-primary-foreground disabled:opacity-60">
										Agendado
									</button>
									<button
										type="button"
										onClick={() => removeWaitEntry(entry)}
										disabled={isSubmitting}
										className="rounded-md border border-border px-3 py-2 font-mono-ui text-[10px] text-foreground-faint disabled:opacity-60">
										Remover
									</button>
								</div>
							</div>
						))}
					</div>
				}
			</div>

			{showClientSheet && (
				<Sheet
					eyebrow="Cliente fixo"
					title={editingClientId ? "Editar cliente" : "Novo cliente fixo"}
					onClose={closeSheets}>
					<form onSubmit={handleClientSubmit} className="space-y-3">
						{formError && (
							<Notice tone="error" title="Erro">
								{formError}
							</Notice>
						)}
						<Field label="Nome">
							<TextInput
								value={clientForm.name}
								onChange={(event) =>
									setClientForm((prev) => ({
										...prev,
										name: event.target.value,
									}))
								}
								disabled={isSubmitting}
								placeholder="Nome do cliente"
							/>
						</Field>
						<Field label="Telefone">
							<TextInput
								value={clientForm.phone}
								onChange={(event) =>
									setClientForm((prev) => ({
										...prev,
										phone: event.target.value,
									}))
								}
								disabled={isSubmitting}
								placeholder="(00) 00000-0000"
							/>
						</Field>
						<div className="grid grid-cols-2 gap-3">
							<Field label="Frequencia de atendimento">
								<select
									value={clientForm.interval_days}
									onChange={(event) =>
										setClientForm((prev) => ({
											...prev,
											interval_days: event.target.value,
										}))
									}
									disabled={isSubmitting}
									className="w-full rounded-md border border-border bg-secondary px-3 py-3 text-sm text-foreground">
									<option value="7">Toda semana (7 dias)</option>
									<option value="14">A cada 15 dias (14 dias)</option>
									<option value="15">A cada 15 dias (15 dias)</option>
									<option value="30">Mensal (30 dias)</option>
								</select>
							</Field>
							<Field label="Horario fixo reservado">
								<TextInput
									type="time"
									value={clientForm.preferred_time}
									onChange={(event) =>
										setClientForm((prev) => ({
											...prev,
											preferred_time: event.target.value,
										}))
									}
									disabled={isSubmitting}
								/>
							</Field>
						</div>
						<div className="grid grid-cols-2 gap-3">
							<Field label={`Total do pacote de ${termoAtendimento.plural.toLowerCase()}`}>
								<TextInput
									type="number"
									min="0"
									value={clientForm.package_total_cuts}
									onChange={(event) =>
										setClientForm((prev) => ({
											...prev,
											package_total_cuts: event.target.value,
										}))
									}
									disabled={isSubmitting}
								/>
							</Field>
						</div>
						<Field label="Observacoes">
							<TextArea
								value={clientForm.notes}
								onChange={(event) =>
									setClientForm((prev) => ({
										...prev,
										notes: event.target.value,
									}))
								}
								disabled={isSubmitting}
								placeholder="Preferencias, forma de pagamento, combinados"
							/>
						</Field>
						<button
							type="submit"
							disabled={isSubmitting}
							className="w-full rounded-md bg-foreground py-3 font-mono-ui text-sm text-primary-foreground disabled:opacity-60">
							{isSubmitting ? "Salvando..." : "Salvar cliente"}
						</button>
					</form>
				</Sheet>
			)}

			{usoClient && (
				<Sheet
					eyebrow="Pacote"
					title={`${termoAtendimento.singular} de ${usoClient.name}`}
					onClose={closeSheets}>
					<form onSubmit={handleUsoSubmit} className="space-y-3">
						{formError && (
							<Notice tone="error" title="Erro">
								{formError}
							</Notice>
						)}
						<div className="grid grid-cols-2 gap-3">
							<Field label="Data">
								<TextInput
									type="date"
									value={usoForm.date}
									onChange={(event) =>
										setUsoForm((prev) => ({
											...prev,
											date: event.target.value,
										}))
									}
									disabled={isSubmitting}
								/>
							</Field>
							<Field label="Horario">
								<TextInput
									type="time"
									value={usoForm.time}
									onChange={(event) =>
										setUsoForm((prev) => ({
											...prev,
											time: event.target.value,
										}))
									}
									disabled={isSubmitting}
								/>
							</Field>
						</div>
						<Field label="Valor">
								<TextInput
									inputMode="decimal"
									value={usoForm.value}
									onChange={(event) =>
										setUsoForm((prev) => ({
											...prev,
											value: event.target.value,
										}))
									}
									disabled={isSubmitting}
									placeholder="45,00"
								/>
						</Field>
						<Field label="Pagamento">
							<select
								value={usoForm.status}
								onChange={(event) =>
									setUsoForm((prev) => ({
										...prev,
										status: event.target.value,
										payment_method_id: "",
									}))
								}
								disabled={isSubmitting || Boolean(editingUsoId)}
								className="w-full rounded-md border border-border bg-secondary px-3 py-3 text-sm text-foreground">
								<option value="normal">Pendente</option>
								<option value="paid">Pago</option>
								<option value="fiado">Fiado</option>
							</select>
						</Field>
						{usoForm.status === "paid" && (
							<div className="grid grid-cols-2 gap-3">
								<Field label="Forma">
									<select
										value={usoForm.payment_method_id}
										onChange={(event) =>
											setUsoForm((prev) => ({
												...prev,
												payment_method_id: event.target.value,
											}))
										}
										className="w-full rounded-md border border-border bg-secondary px-3 py-3 text-sm text-foreground">
										<option value="">Selecione</option>
										{paymentMethods
											.filter((method) => method.active !== false && method.code !== "fiado")
											.map((method) => (
												<option key={method.id} value={method.id}>{method.name}</option>
											))}
									</select>
								</Field>
								<Field label="Data do pagamento">
									<TextInput
										type="date"
										value={usoForm.payment_date}
										onChange={(event) => setUsoForm((prev) => ({ ...prev, payment_date: event.target.value }))}
									/>
								</Field>
							</div>
						)}
						{usoForm.status === "fiado" && (
							<Field label="Vencimento">
								<TextInput
									type="date"
									value={usoForm.due_date}
									onChange={(event) => setUsoForm((prev) => ({ ...prev, due_date: event.target.value }))}
								/>
							</Field>
						)}
						<Field label="Observacoes">
							<TextArea
								value={usoForm.notes}
								onChange={(event) =>
									setUsoForm((prev) => ({
										...prev,
										notes: event.target.value,
									}))
								}
								disabled={isSubmitting}
								placeholder="Detalhe do atendimento"
							/>
						</Field>
						<button
							type="submit"
							disabled={isSubmitting}
							className="w-full rounded-md bg-foreground py-3 font-mono-ui text-sm text-primary-foreground disabled:opacity-60">
							{isSubmitting ? "Salvando..." : editingUsoId ? "Confirmar recebimento" : `Registrar ${atendimentoLower}`}
						</button>
					</form>
				</Sheet>
			)}

			{showWaitSheet && (
				<Sheet eyebrow="Lista de espera" title="Novo aguardando" onClose={closeSheets}>
					<form onSubmit={handleWaitSubmit} className="space-y-3">
						{formError && (
							<Notice tone="error" title="Erro">
								{formError}
							</Notice>
						)}
						<Field label="Nome">
							<TextInput
								value={waitForm.name}
								onChange={(event) =>
									setWaitForm((prev) => ({ ...prev, name: event.target.value }))
								}
								disabled={isSubmitting}
								placeholder="Nome do cliente"
							/>
						</Field>
						<Field label="Telefone">
							<TextInput
								value={waitForm.phone}
								onChange={(event) =>
									setWaitForm((prev) => ({ ...prev, phone: event.target.value }))
								}
								disabled={isSubmitting}
								placeholder="(00) 00000-0000"
							/>
						</Field>
						<Field label="Preferencia">
							<TextInput
								value={waitForm.preference}
								onChange={(event) =>
									setWaitForm((prev) => ({
										...prev,
										preference: event.target.value,
									}))
								}
								disabled={isSubmitting}
								placeholder="Terça cedo, sábado se abrir vaga"
							/>
						</Field>
						<Field label="Observacoes">
							<TextArea
								value={waitForm.notes}
								onChange={(event) =>
									setWaitForm((prev) => ({ ...prev, notes: event.target.value }))
								}
								disabled={isSubmitting}
								placeholder="Mensagem, urgencia ou outro detalhe"
							/>
						</Field>
						<button
							type="submit"
							disabled={isSubmitting}
							className="w-full rounded-md bg-foreground py-3 font-mono-ui text-sm text-primary-foreground disabled:opacity-60">
							{isSubmitting ? "Salvando..." : "Adicionar na espera"}
						</button>
					</form>
				</Sheet>
			)}

			{scheduleClient && (
				<AppointmentDialog
					appointment={scheduleClient.next_appointment || null}
					dayKey={scheduleClient.next_appointment?.date || scheduleClient.next_due_date || formatDayKey(new Date())}
					defaultClientId={scheduleClient.id}
					defaultClientName={scheduleClient.name}
					defaultTimeSlot={scheduleClient.next_appointment?.time || scheduleClient.preferred_time || "17:30"}
					forcedProfissionalId={scheduleClient.profissional_id}
					canChooseDate
					onClose={() => setScheduleClient(null)}
					onSave={async () => {
						setScheduleClient(null);
						await reload();
					}}
					onError={setErrorMessage}
				/>
			)}

			<BottomNav />
		</div>
	);
}
