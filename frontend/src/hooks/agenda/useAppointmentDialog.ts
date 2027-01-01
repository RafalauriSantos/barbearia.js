import { useCallback, useState } from "react";
import { getDefaultTimeSlot } from "@/lib/agenda/horario";

export function useAppointmentDialog({
	isAdmin,
	selectedProfissionalId,
	todaySelected,
	setFeedbackMessage,
	setSelectedAppointment,
}: any) {
	const [dialogOpen, setDialogOpen] = useState(false);
	const [editingAppt, setEditingAppt] = useState<any>(undefined);
	const [defaultTimeSlot, setDefaultTimeSlot] = useState("09:00");

	const openNewAppointment = useCallback(() => {
		if (isAdmin && !selectedProfissionalId) {
			setFeedbackMessage("Selecione uma agenda antes de adicionar cliente.");
			return;
		}
		setEditingAppt(undefined);
		setDefaultTimeSlot(todaySelected ? getDefaultTimeSlot() : "09:00");
		setDialogOpen(true);
		setFeedbackMessage("");
	}, [isAdmin, selectedProfissionalId, setFeedbackMessage, todaySelected]);

	const openDetails = (appointment: any) => {
		setSelectedAppointment(null);
		setEditingAppt(appointment);
		setDefaultTimeSlot(appointment.time_slot || "09:00");
		setDialogOpen(true);
	};

	return {
		dialogOpen,
		editingAppt,
		defaultTimeSlot,
		openNewAppointment,
		openDetails,
		closeDialog: () => setDialogOpen(false),
	};
}
