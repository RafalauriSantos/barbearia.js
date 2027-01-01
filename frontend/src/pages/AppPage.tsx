import { useCallback, useEffect, useState } from "react";
import { AppointmentDialog } from "@/components/AppointmentDialog";
import { AppointmentsList } from "@/components/AppointmentsList";
import { BottomNav } from "@/components/BottomNav";
import { Notice } from "@/components/ScreenPrimitives";
import { deleteAppointment } from "@/lib/store";
import { useAuth } from "@/context/AuthContext";
import { scheduleIdleTask } from "@/lib/agenda/ociosidade";
import { PaymentQuickSheet } from "@/components/agenda/PaymentQuickSheet";
import { AppointmentItemsSheet } from "@/components/agenda/AppointmentItemsSheet";
import { AgendaHeader } from "@/components/agenda/AgendaHeader";
import { useItemsDraft } from "@/hooks/agenda/useItemsDraft";
import { useAgendaTeam } from "@/hooks/agenda/useAgendaTeam";
import { useBackgroundCatalog } from "@/hooks/agenda/useBackgroundCatalog";
import { useAgendaDay } from "@/hooks/agenda/useAgendaDay";
import { useAppointmentStatus } from "@/hooks/agenda/useAppointmentStatus";
import { useAgendaStart } from "@/hooks/agenda/useAgendaStart";
import { useAgendaDate } from "@/hooks/agenda/useAgendaDate";
import { useAppointmentDialog } from "@/hooks/agenda/useAppointmentDialog";

export default function AppPage() {
	const { user } = useAuth();
	const isAdmin = user?.role === "admin";
	const initialCache = useAgendaStart(user);
	const { currentDate, dayKey, todaySelected, prevDay, nextDay } = useAgendaDate();
	const [errorMessage, setErrorMessage] = useState("");
	const [feedbackMessage, setFeedbackMessage] = useState("");
	const [selectedAppointment, setSelectedAppointment] = useState<any>(null);

	const {
		profissionais,
		activeProfissionalId,
		setActiveProfissionalId,
		profissionalOptions,
		activeExternalProfissional,
		activeAgendaName,
		activeAgendaPhotoUrl,
		agendaSubtitle,
		nomeNegocio,
	} = useAgendaTeam({ user, isAdmin, initialCache, setErrorMessage });
	const ownProfissionalId = user?.profissional_id || "";
	const selectedProfissionalId = activeProfissionalId || ownProfissionalId || "";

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
	} = useAgendaDay({ initialCache, dayKey, selectedProfissionalId, setErrorMessage });

	useEffect(() => {
		if (!dashboardReady) return undefined;
		return scheduleIdleTask(() => {
			void ensureCatalogLoaded();
			void ensurePaymentMethodsLoaded();
		});
	}, [dashboardReady, ensureCatalogLoaded, ensurePaymentMethodsLoaded]);

	const { dialogOpen, editingAppt, defaultTimeSlot, openNewAppointment, openDetails, closeDialog } =
		useAppointmentDialog({
			isAdmin,
			selectedProfissionalId,
			todaySelected,
			setFeedbackMessage,
			setSelectedAppointment,
		});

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
				nomeNegocio={nomeNegocio}
				profissionalOptions={profissionalOptions}
				activeProfissionalId={activeProfissionalId}
				activeExternalProfissional={activeExternalProfissional}
				onSelectProfissional={(id: string) => {
					setActiveProfissionalId(id);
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
					profissionais={profissionais}
					canChooseProfissional={false}
					defaultProfissionalId={selectedProfissionalId}
					forcedProfissionalId={selectedProfissionalId}
					defaultTimeSlot={defaultTimeSlot}
					onClose={closeDialog}
					onSave={reload}
					onError={setErrorMessage}
				/>
			)}
		</div>
	);
}
