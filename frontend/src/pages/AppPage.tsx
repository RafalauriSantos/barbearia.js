import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppointmentDialog } from "@/components/AppointmentDialog";
import { AppointmentsList } from "@/components/AppointmentsList";
import { BottomNav } from "@/components/BottomNav";
import { IconButton, Notice } from "@/components/ScreenPrimitives";
import {
	deleteAppointment,
	formatCurrency,
	formatDateDisplay,
	formatDayKey,
	getCachedAppointmentsForDay,
	getCachedBarbers,
	getCachedDaySummaryFromAppointments,
	getCachedPaymentMethods,
	getCachedProducts,
	getCachedProfile,
	getCachedServices,
	getAppointmentsForDayWithFilters,
	getDaySummaryFromAppointments,
	isToday,
	loadProducts,
	loadServices,
	loadBarbers,
	loadPaymentMethods,
	loadProfile,
	updateAppointment,
} from "@/lib/store";
import { useAuth } from "@/context/AuthContext";
import {
	markStartupMetric,
	measureStartupMetric,
} from "@/lib/startupMetrics";
import { useNavigate } from "react-router-dom";
import { getAvatarColor, getInitials, isOwnBarber } from "@/lib/agenda/barbeiros";
import { getDefaultTimeSlot } from "@/lib/agenda/horario";
import { scheduleIdleTask } from "@/lib/agenda/ociosidade";
import { PaymentQuickSheet } from "@/components/agenda/PaymentQuickSheet";
import { AppointmentItemsSheet } from "@/components/agenda/AppointmentItemsSheet";
import { useItemsDraft } from "@/hooks/agenda/useItemsDraft";
const EMPTY_SUMMARY = {
	totalReceived: 0,
	totalClients: 0,
	totalIncome: 0,
	totalExpenses: 0,
	paid: 0,
	pending: 0,
	toCollect: 0,
	overdue: 0,
};

export default function AppPage() {
	const navigate = useNavigate();
	const { user } = useAuth();
	const isAdmin = user?.role === "admin";
	const initialCacheRef = useRef<any>(null);
	if (!initialCacheRef.current) {
		const initialDayKey = formatDayKey(new Date());
		const initialOwnBarberId = user?.barbeiro_id || "";
		const initialAppointmentFilters =
			initialOwnBarberId ? { barbeiro_id: initialOwnBarberId } : {};
		const cachedAppointments = getCachedAppointmentsForDay(
			initialDayKey,
			initialAppointmentFilters,
		);
		initialCacheRef.current = {
			dayKey: initialDayKey,
			appointments: cachedAppointments,
			profile: getCachedProfile(),
			barbers: getCachedBarbers(),
			services: getCachedServices(),
			products: getCachedProducts(),
			paymentMethods: getCachedPaymentMethods(),
		};
	}
	const initialCache = initialCacheRef.current || {
		dayKey: formatDayKey(new Date()),
		appointments: [],
		profile: null,
		barbers: [],
		services: [],
		products: [],
		paymentMethods: [],
	};
	const [currentDate, setCurrentDate] = useState(new Date());
	const [appointments, setAppointments] = useState(
		initialCache.appointments || [],
	);
	const [summary, setSummary] = useState(
		getCachedDaySummaryFromAppointments(
			initialCache.dayKey,
			initialCache.appointments || [],
		) || EMPTY_SUMMARY,
	);
	const [isLoading, setIsLoading] = useState(!initialCache.appointments);
	const hasLoadedRef = useRef(Boolean(initialCache.appointments));
	const startupReloadRef = useRef(true);
	const [dashboardReady, setDashboardReady] = useState(
		Boolean(initialCache.appointments),
	);
	const [errorMessage, setErrorMessage] = useState("");
	const [feedbackMessage, setFeedbackMessage] = useState("");
	const [dialogOpen, setDialogOpen] = useState(false);
	const [editingAppt, setEditingAppt] = useState<any>(undefined);
	const [defaultTimeSlot, setDefaultTimeSlot] = useState("09:00");
	const [selectedAppointment, setSelectedAppointment] = useState<any>(null);
	const [services, setServices] = useState<any[]>(initialCache.services || []);
	const [products, setProducts] = useState<any[]>(initialCache.products || []);
	const [paymentMethods, setPaymentMethods] = useState<any[]>(
		initialCache.paymentMethods || [],
	);
	const [isLoadingCatalog, setIsLoadingCatalog] = useState(
		!(initialCache.services && initialCache.products),
	);
	const [isLoadingPaymentMethods, setIsLoadingPaymentMethods] = useState(
		!initialCache.paymentMethods,
	);
	const [barbers, setBarbers] = useState<any[]>(initialCache.barbers || []);
	const [profile, setProfile] = useState<any>(initialCache.profile || null);
	const [activeBarberId, setActiveBarberId] = useState("");
	const [savingStatusId, setSavingStatusId] = useState("");
	const [paymentAppointment, setPaymentAppointment] = useState<any>(null);
	const appointmentsRef = useRef(appointments);
	const savingStatusIdRef = useRef(savingStatusId);
	const catalogRequestRef = useRef<Promise<any> | null>(null);
	const paymentMethodsRequestRef = useRef<Promise<any> | null>(null);
	const catalogLoadedRef = useRef(
		Boolean(initialCache.services && initialCache.products),
	);
	const paymentMethodsLoadedRef = useRef(Boolean(initialCache.paymentMethods));
	const mountedRef = useRef(true);
	const appPageStartMarkedRef = useRef(false);
	const dayKey = formatDayKey(currentDate);
	const ownBarberId = user?.barbeiro_id || "";
	const selectedBarberId = activeBarberId || ownBarberId || "";

	appointmentsRef.current = appointments;
	savingStatusIdRef.current = savingStatusId;

	if (!appPageStartMarkedRef.current) {
		appPageStartMarkedRef.current = true;
		markStartupMetric("app-page:start", { route: "/app" });
	}

	const barberOptions = useMemo(() => {
		if (!isAdmin) return [];
		return barbers
			.filter((barber) => !isOwnBarber(barber, user))
			.map((barber, index) => ({
				...barber,
				photo_url: barber.photo_url || barber.foto_url || null,
				color: getAvatarColor(index),
			}));
	}, [barbers, isAdmin, user]);
	const activeExternalBarber = useMemo(
		() => barberOptions.find((barber) => barber.id === activeBarberId) || null,
		[activeBarberId, barberOptions],
	);
	const ownAgendaName = profile?.barberName || user?.nome || "Minha agenda";
	const ownAgendaPhotoUrl = profile?.barberPhotoUrl || profile?.photo_url || "";
	const activeAgendaName =
		activeExternalBarber ?
			activeExternalBarber.name || activeExternalBarber.nome
		:	ownAgendaName;
	const activeAgendaPhotoUrl =
		activeExternalBarber ?
			activeExternalBarber.photo_url || activeExternalBarber.foto_url
		:	ownAgendaPhotoUrl;
	const agendaSubtitle =
		activeExternalBarber ?
			`agenda de ${activeExternalBarber.name || activeExternalBarber.nome}`
		:	"sua agenda";
	const todaySelected = isToday(currentDate);
	const sortedAppointments = useMemo(() => {
		return [...appointments].sort((first, second) =>
			String(first.time_slot || "").localeCompare(
				String(second.time_slot || ""),
			),
		);
	}, [appointments]);

	useEffect(() => {
		return () => {
			mountedRef.current = false;
		};
	}, []);

	const ensureCatalogLoaded = useCallback(() => {
		if (catalogLoadedRef.current) return Promise.resolve();
		if (catalogRequestRef.current) return catalogRequestRef.current;

		markStartupMetric("background:catalog:start");
		setIsLoadingCatalog(true);
		catalogRequestRef.current = Promise.all([
			loadServices({ force: false }),
			loadProducts({ force: false }),
		])
			.then(([serviceList, productList]) => {
				if (mountedRef.current) {
					setServices(serviceList);
					setProducts(productList);
				}
				catalogLoadedRef.current = true;
				markStartupMetric("background:catalog:end", {
					status: "success",
				});
				measureStartupMetric(
					"background:catalog",
					"background:catalog:start",
					"background:catalog:end",
					{ status: "success" },
				);
			})
			.catch(() => {
				if (
					mountedRef.current &&
					!(initialCache.services && initialCache.products)
				) {
					setServices([]);
					setProducts([]);
				}
				markStartupMetric("background:catalog:end", {
					status: "error",
				});
				measureStartupMetric(
					"background:catalog",
					"background:catalog:start",
					"background:catalog:end",
					{ status: "error" },
				);
			})
			.finally(() => {
				catalogRequestRef.current = null;
				if (mountedRef.current) {
					setIsLoadingCatalog(false);
				}
			});

		return catalogRequestRef.current;
	}, [initialCache.products, initialCache.services]);

	const ensurePaymentMethodsLoaded = useCallback(() => {
		if (paymentMethodsLoadedRef.current) return Promise.resolve();
		if (paymentMethodsRequestRef.current) return paymentMethodsRequestRef.current;

		markStartupMetric("background:payment-methods:start");
		setIsLoadingPaymentMethods(true);
		paymentMethodsRequestRef.current = loadPaymentMethods({ force: false })
			.then((list) => {
				if (mountedRef.current) setPaymentMethods(list);
				paymentMethodsLoadedRef.current = true;
				markStartupMetric("background:payment-methods:end", {
					status: "success",
				});
				measureStartupMetric(
					"background:payment-methods",
					"background:payment-methods:start",
					"background:payment-methods:end",
					{ status: "success" },
				);
			})
			.catch(() => {
				if (mountedRef.current && !initialCache.paymentMethods) {
					setPaymentMethods([]);
				}
				markStartupMetric("background:payment-methods:end", {
					status: "error",
				});
				measureStartupMetric(
					"background:payment-methods",
					"background:payment-methods:start",
					"background:payment-methods:end",
					{ status: "error" },
				);
			})
			.finally(() => {
				paymentMethodsRequestRef.current = null;
				if (mountedRef.current) setIsLoadingPaymentMethods(false);
			});

		return paymentMethodsRequestRef.current;
	}, [initialCache.paymentMethods]);

	useEffect(() => {
		loadProfile({ force: false })
			.then((data) => setProfile(data || {}))
			.catch(() => {
				if (!initialCache.profile) setProfile({});
			});
	}, [initialCache.profile]);

	useEffect(() => {
		if (!isAdmin) return;
		loadBarbers({ force: false })
			.then((list) => {
				setBarbers(list);
				setActiveBarberId((current) => {
					const availableIds = new Set(
						list
							.filter((barber: any) => !isOwnBarber(barber, user))
							.map((barber: any) => barber.id),
					);
					if (current && availableIds.has(current)) return current;
					return "";
				});
			})
			.catch((error: any) => {
				if (!initialCache.barbers) setBarbers([]);
				setErrorMessage(error?.message || "Falha ao carregar barbeiros.");
			});
	}, [initialCache.barbers, isAdmin, user]);

	const reload = useCallback(async ({ force = true } = {}) => {
		const hasLoaded = hasLoadedRef.current;
		setIsLoading(!hasLoaded);
		setErrorMessage("");
		try {
			const params = selectedBarberId ? { barbeiro_id: selectedBarberId } : {};
			const list = await getAppointmentsForDayWithFilters(dayKey, params, {
				force,
			});
			setAppointments(list);
			const nextSummary = await getDaySummaryFromAppointments(dayKey, list, {
				force,
			});
			setSummary(nextSummary);
		} catch (error: any) {
			if (!hasLoaded) {
				setAppointments([]);
				setSummary(EMPTY_SUMMARY);
			}
			setErrorMessage(
				error?.message || "Falha ao carregar os agendamentos do dia.",
			);
		} finally {
			setIsLoading(false);
			hasLoadedRef.current = true;
			setDashboardReady(true);
		}
	}, [dayKey, selectedBarberId]);

	useEffect(() => {
		const force = !startupReloadRef.current;
		startupReloadRef.current = false;
		reload({ force });
	}, [reload]);

	useEffect(() => {
		if (!dashboardReady) return undefined;
		return scheduleIdleTask(() => {
			void ensureCatalogLoaded();
			void ensurePaymentMethodsLoaded();
		});
	}, [dashboardReady, ensureCatalogLoaded, ensurePaymentMethodsLoaded]);

	const prevDay = () => {
		const next = new Date(currentDate);
		next.setDate(next.getDate() - 1);
		setCurrentDate(next);
	};

	const nextDay = () => {
		const next = new Date(currentDate);
		next.setDate(next.getDate() + 1);
		setCurrentDate(next);
	};

	const openNewAppointment = useCallback(() => {
		if (isAdmin && !selectedBarberId) {
			setFeedbackMessage("Selecione uma agenda antes de adicionar cliente.");
			return;
		}
		setEditingAppt(undefined);
		setDefaultTimeSlot(todaySelected ? getDefaultTimeSlot() : "09:00");
		setDialogOpen(true);
		setFeedbackMessage("");
	}, [isAdmin, selectedBarberId, todaySelected]);

	const openDetails = (appointment: any) => {
		setSelectedAppointment(null);
		setEditingAppt(appointment);
		setDefaultTimeSlot(appointment.time_slot || "09:00");
		setDialogOpen(true);
	};

	const {
		itemDraft,
		itemError,
		isSavingItems,
		draftTotal,
		setAutoValueForDraft,
		startDraft,
		updateDraftQuantity,
		removeDraftItem,
		addDraftItem,
		saveDraftItems,
	} = useItemsDraft({ selectedAppointment, setSelectedAppointment, reload });

	const openQuickItems = useCallback((appointment: any) => {
		void ensureCatalogLoaded();
		startDraft(appointment);
		setSelectedAppointment(appointment);
	}, [ensureCatalogLoaded, startDraft]);

	const removeAppointment = async (appointment: any) => {
		if (!window.confirm("Remover este cliente da agenda?")) return;
		setSelectedAppointment(null);
		setErrorMessage("");
		try {
			await deleteAppointment(appointment.id);
			await reload();
		} catch (error: any) {
			setErrorMessage(error?.message || "Nao foi possivel remover cliente.");
		}
	};

	const changeAppointmentStatusBySwipe = useCallback(
		async (appointment: any, status: any) => {
		if (status === "paid") {
			void ensurePaymentMethodsLoaded();
			setPaymentAppointment(appointment);
			setFeedbackMessage("");
			return;
		}
		if (savingStatusIdRef.current || appointment.status === status) return;
		savingStatusIdRef.current = appointment.id;
		setSavingStatusId(appointment.id);
		setFeedbackMessage("");
		setErrorMessage("");
		const previousAppointments = appointmentsRef.current;
		const optimisticAppointment = {
			...appointment,
			status,
			prazo_date: status === "fiado" ? appointment.prazo_date || null : null,
		};
		setAppointments((current: any[]) => {
			const nextAppointments = current.map((item: any) =>
				item.id === appointment.id ? optimisticAppointment : item,
			);
			appointmentsRef.current = nextAppointments;
			return nextAppointments;
		});
		try {
			await updateAppointment(appointment.id, {
				status,
				prazo_date:
					status === "fiado" ? appointment.prazo_date || null : null,
			});
			savingStatusIdRef.current = "";
			setSavingStatusId("");
			await reload();
		} catch (error) {
			appointmentsRef.current = previousAppointments;
			setAppointments(previousAppointments);
			setErrorMessage((error as any)?.message || "Nao foi possivel atualizar o status.");
		} finally {
			savingStatusIdRef.current = "";
			setSavingStatusId("");
		}
	}, [ensurePaymentMethodsLoaded, reload]);

	const confirmAppointmentPayment = async (method: any, paymentDate: string) => {
		if (!paymentAppointment || savingStatusId) return;
		const appointment = paymentAppointment;
		const previousAppointments = appointments;
		const grossValue = Number(appointment.value || 0);
		const feePercent = Number(method.fee_percent || 0);
		const feeValue =
			Math.round(((grossValue * feePercent) / 100 + Number.EPSILON) * 100) /
			100;
		const optimisticAppointment = {
			...appointment,
			status: "paid",
			payment_method_id: method.id,
			payment_method_code: method.code,
			payment_method_name: method.name,
			payment_date: paymentDate,
			forma_pagamento_id: method.id,
			forma_pagamento: method.code,
			payment_fee_percent: feePercent,
			payment_fee_value: feeValue,
			net_value: Math.max(grossValue - feeValue, 0),
			prazo_date: null,
		};

		setSavingStatusId(appointment.id);
		setPaymentAppointment(null);
		setFeedbackMessage("");
		setErrorMessage("");
		setAppointments((current: any[]) =>
			current.map((item: any) =>
				item.id === appointment.id ? optimisticAppointment : item,
			),
		);
		try {
			const updated = await updateAppointment(appointment.id, {
				status: "paid",
				payment_method_id: method.id,
				payment_date: paymentDate,
				prazo_date: null,
			});
			setAppointments((current: any[]) =>
				current.map((item: any) =>
					item.id === updated.id ? updated : item,
				),
			);
			reload();
		} catch (error) {
			setAppointments(previousAppointments);
			setErrorMessage((error as any)?.message || "Nao foi possivel receber pagamento.");
		} finally {
			setSavingStatusId("");
		}
	};

	const shopName = profile?.shopName || "Marque's";

	return (
		<div className="wrap flex flex-col h-[var(--app-height)] max-h-[var(--app-height)] bg-[var(--bg)] text-[var(--white)] overflow-hidden">
			<header className="agenda-header">
				<div className="flex items-center justify-between">
					<div className="profile">
						<div className="avatar-agenda overflow-hidden">
							{activeAgendaPhotoUrl ?
								<img
									src={activeAgendaPhotoUrl}
									alt={activeAgendaName}
									className="h-full w-full object-cover rounded-full"
								/>
							:	<span>{getInitials(activeAgendaName)}</span>}
						</div>
						<div>
							<div className="profile-name">{activeAgendaName}</div>
							<p className="sr-only">{agendaSubtitle}</p>
							<div className="profile-shop">{shopName}</div>
						</div>
					</div>
					<IconButton
						label="Configurações"
						onClick={() => navigate("/settings")}
						className="h-8 w-8 text-[var(--gray)] hover:text-[var(--white)]">
						⚙
					</IconButton>
				</div>

				{barberOptions.length > 0 && (
					<div className="mt-3">
						<div className="flex gap-3 overflow-x-auto pb-1 no-scrollbar">
							{barberOptions.map((barber: any, index: number) => {
								const isActive = activeBarberId === barber.id;
								return (
									<button
										key={barber.id}
										type="button"
										onClick={() => {
											setActiveBarberId(barber.id);
											setFeedbackMessage("");
										}}
										className="flex shrink-0 flex-col items-center gap-1">
										<div
											className={`flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border-2 ${
												isActive ? "border-[var(--green)]" : "border-transparent"
											}`}
											style={{
												background: barber.color || getAvatarColor(index),
											}}>
											{barber.photo_url ?
												<img
													src={barber.photo_url}
													alt={barber.name}
													className="h-full w-full object-cover"
												/>
											:	<span className="text-[10px] font-semibold text-white">
													{getInitials(barber.name || barber.nome)}
												</span>
											}
										</div>
										<span
											className={`max-w-[52px] truncate text-[8px] ${
												isActive ? "text-[var(--green)]" : "text-[var(--gray)]"
											}`}>
											{barber.name || barber.nome}
										</span>
									</button>
								);
							})}
							{activeExternalBarber && (
								<button
									type="button"
									onClick={() => {
										setActiveBarberId("");
										setFeedbackMessage("");
									}}
									className="mt-0.5 flex h-9 shrink-0 items-center rounded-full border border-[#14532d]/80 bg-[#052e1b] px-3 font-mono-ui text-[10px] lowercase text-[var(--green)] transition-colors">
									← minha agenda
								</button>
							)}
						</div>
					</div>
				)}

				<div className="stats-card-compact stats-agenda">
					<div className="stat-agenda green">
						Recebido <b>{'\u200B'}{formatCurrency(summary.totalReceived)}</b>
					</div>
					<div className="stat-divider" />
					<div className="stat-agenda amber">
						A cobrar <b>{'\u200B'}{formatCurrency(summary.toCollect)}</b>
					</div>
				</div>

				<div className="date-row">
					<button
						type="button"
						onClick={prevDay}
						aria-label="Dia anterior"
						className="arrow-btn">
						‹
					</button>
					<div className="date-pill">
						{formatDateDisplay(currentDate)}
						{todaySelected && <span className="today-tag">hoje</span>}
					</div>
					<button
						type="button"
						onClick={nextDay}
						aria-label="Próximo dia"
						className="arrow-btn">
						›
					</button>
				</div>
			</header>

			<main className="min-h-0 flex-1 overflow-y-auto safe-bottom pb-36">
				<AppointmentsList
					appointments={sortedAppointments}
					isLoading={isLoading}
					savingStatusId={savingStatusId}
					onCreate={openNewAppointment}
					onOpen={openQuickItems}
					onStatusChange={changeAppointmentStatusBySwipe}>
					{feedbackMessage && (
						<div className="mb-3">
							<Notice tone="error">{feedbackMessage}</Notice>
						</div>
					)}
					{errorMessage && (
						<div className="mb-3">
							<Notice
								tone="error"
								title="Erro"
								action={
									<button
										type="button"
										onClick={() => reload()}
										className="rounded-md border border-border px-3 py-2 font-mono-ui text-[10px] text-foreground">
										Tentar novamente
									</button>
								}>
								{errorMessage}
							</Notice>
						</div>
					)}
				</AppointmentsList>
			</main>

			<BottomNav />

			{selectedAppointment && (
				<AppointmentItemsSheet
					appointment={selectedAppointment}
					draft={itemDraft}
					draftTotal={draftTotal}
					itemError={itemError}
					isSaving={isSavingItems}
					services={services}
					products={products}
					isLoadingCatalog={isLoadingCatalog}
					onClose={() => setSelectedAppointment(null)}
					onUseItemsTotal={() => setAutoValueForDraft(true)}
					onUpdateQuantity={updateDraftQuantity}
					onRemoveItem={removeDraftItem}
					onAddItem={addDraftItem}
					onOpenDetails={openDetails}
					onRemoveAppointment={removeAppointment}
					onSave={saveDraftItems}
				/>
			)}

			{paymentAppointment && (
				<PaymentQuickSheet
					appointment={paymentAppointment}
					methods={paymentMethods}
					isLoading={isLoadingPaymentMethods}
					isSaving={savingStatusId === paymentAppointment.id}
					onClose={() => {
						if (!savingStatusId) setPaymentAppointment(null);
					}}
					onConfirm={confirmAppointmentPayment}
				/>
			)}

			{dialogOpen && (
				<AppointmentDialog
					dayKey={dayKey}
					appointment={editingAppt}
					barbers={barbers}
					canChooseBarber={false}
					defaultBarberId={selectedBarberId}
					forcedBarberId={selectedBarberId}
					defaultTimeSlot={defaultTimeSlot}
					onClose={() => setDialogOpen(false)}
					onSave={reload}
					onError={setErrorMessage}
				/>
			)}
		</div>
	);
}
