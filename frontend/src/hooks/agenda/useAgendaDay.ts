import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	getAppointmentsForDayWithFilters,
	getCachedDaySummaryFromAppointments,
	getDaySummaryFromAppointments,
} from "@/lib/store";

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

export function useAgendaDay({
	initialCache,
	dayKey,
	selectedProfissionalId,
	setErrorMessage,
}: any) {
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
	const sortedAppointments = useMemo(() => {
		return [...appointments].sort((first, second) =>
			String(first.time_slot || "").localeCompare(
				String(second.time_slot || ""),
			),
		);
	}, [appointments]);

	const reload = useCallback(async ({ force = true } = {}) => {
		const hasLoaded = hasLoadedRef.current;
		setIsLoading(!hasLoaded);
		setErrorMessage("");
		try {
			const params = selectedProfissionalId ? { profissional_id: selectedProfissionalId } : {};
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
	}, [dayKey, selectedProfissionalId]);

	useEffect(() => {
		const force = !startupReloadRef.current;
		startupReloadRef.current = false;
		reload({ force });
	}, [reload]);

	return {
		appointments,
		setAppointments,
		summary,
		isLoading,
		dashboardReady,
		sortedAppointments,
		reload,
	};
}
