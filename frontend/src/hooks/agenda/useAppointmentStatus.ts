import { useCallback, useRef, useState } from "react";
import { updateAppointment } from "@/lib/store";

export function useAppointmentStatus({
	appointments,
	setAppointments,
	reload,
	ensurePaymentMethodsLoaded,
	setFeedbackMessage,
	setErrorMessage,
}: any) {
	const [savingStatusId, setSavingStatusId] = useState("");
	const [paymentAppointment, setPaymentAppointment] = useState<any>(null);
	const appointmentsRef = useRef(appointments);
	const savingStatusIdRef = useRef(savingStatusId);

	appointmentsRef.current = appointments;
	savingStatusIdRef.current = savingStatusId;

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

	return {
		savingStatusId,
		paymentAppointment,
		setPaymentAppointment,
		changeAppointmentStatusBySwipe,
		confirmAppointmentPayment,
	};
}
