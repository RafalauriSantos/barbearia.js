import { useCallback, useEffect, useRef, useState } from "react";
import { AppointmentDialog } from "@/components/AppointmentDialog";
import { AppointmentsList } from "@/components/AppointmentsList";
import { BottomNav } from "@/components/BottomNav";
import { Notice } from "@/components/ScreenPrimitives";
import {
	deleteAppointment,
	formatDayKey,
	getCachedAppointmentsForDay,
	getCachedBarbers,
	getCachedPaymentMethods,
	getCachedProducts,
	getCachedProfile,
	getCachedServices,
	isToday,
} from "@/lib/store";
import { useAuth } from "@/context/AuthContext";
import { markStartupMetric } from "@/lib/startupMetrics";
import { getDefaultTimeSlot } from "@/lib/agenda/horario";
import { scheduleIdleTask } from "@/lib/agenda/ociosidade";
import { PaymentQuickSheet } from "@/components/agenda/PaymentQuickSheet";
import { AppointmentItemsSheet } from "@/components/agenda/AppointmentItemsSheet";
import { AgendaHeader } from "@/components/agenda/AgendaHeader";
import { useItemsDraft } from "@/hooks/agenda/useItemsDraft";
import { useAgendaTeam } from "@/hooks/agenda/useAgendaTeam";
import { useBackgroundCatalog } from "@/hooks/agenda/useBackgroundCatalog";
import { useAgendaDay } from "@/hooks/agenda/useAgendaDay";
import { useAppointmentStatus } from "@/hooks/agenda/useAppointmentStatus";

export default function AppPage() {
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
	const [errorMessage, setErrorMessage] = useState("");
	const [feedbackMessage, setFeedbackMessage] = useState("");
	const [dialogOpen, setDialogOpen] = useState(false);
	const [editingAppt, setEditingAppt] = useState<any>(undefined);
	const [defaultTimeSlot, setDefaultTimeSlot] = useState("09:00");
	const [selectedAppointment, setSelectedAppointment] = useState<any>(null);
	const appPageStartMarkedRef = useRef(false);

	if (!appPageStartMarkedRef.current) {
		appPageStartMarkedRef.current = true;
		markStartupMetric("app-page:start", { route: "/app" });
	}

	const {
		barbers,
		activeBarberId,
		setActiveBarberId,
		barberOptions,
		activeExternalBarber,
		activeAgendaName,
		activeAgendaPhotoUrl,
		agendaSubtitle,
		shopName,
	} = useAgendaTeam({ user, isAdmin, initialCache, setErrorMessage });
	const dayKey = formatDayKey(currentDate);
	const ownBarberId = user?.barbeiro_id || "";
	const selectedBarberId = activeBarberId || ownBarberId || "";
	const todaySelected = isToday(currentDate);

	const {
		services,
		products,
		paymentMethods,
		isLoadingCatalog,
		isLoadingPaymentMethods,
		ensureCatalogLoaded,
		ensurePaymentMethodsLoaded,
	} = useBackgroundCatalog({ initialCache });

	const {
		appointments,
		setAppointments,
		summary,
		isLoading,
		dashboardReady,
		sortedAppointments,
		reload,
	} = useAgendaDay({ initialCache, dayKey, selectedBarberId, setErrorMessage });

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

	const {
		savingStatusId,
		paymentAppointment,
		setPaymentAppointment,
		changeAppointmentStatusBySwipe,
		confirmAppointmentPayment,
	} = useAppointmentStatus({
		appointments,
		setAppointments,
		reload,
		ensurePaymentMethodsLoaded,
		setFeedbackMessage,
		setErrorMessage,
	});

	return (
		<div className="wrap flex flex-col h-[var(--app-height)] max-h-[var(--app-height)] bg-[var(--bg)] text-[var(--white)] overflow-hidden">
			<AgendaHeader
				activeAgendaName={activeAgendaName}
				activeAgendaPhotoUrl={activeAgendaPhotoUrl}
				agendaSubtitle={agendaSubtitle}
				shopName={shopName}
				barberOptions={barberOptions}
				activeBarberId={activeBarberId}
				activeExternalBarber={activeExternalBarber}
				onSelectBarber={(id: string) => {
					setActiveBarberId(id);
					setFeedbackMessage("");
				}}
				summary={summary}
				currentDate={currentDate}
				todaySelected={todaySelected}
				onPrevDay={prevDay}
				onNextDay={nextDay}
			/>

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
