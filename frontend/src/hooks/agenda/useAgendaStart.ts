import { useRef } from "react";
import {
	formatDayKey,
	getCachedAppointmentsForDay,
	getCachedProfissionais,
	getCachedPaymentMethods,
	getCachedProducts,
	getCachedProfile,
	getCachedServices,
} from "@/lib/store";
import { markStartupMetric } from "@/lib/startupMetrics";

export function useAgendaStart(user: any) {
	const initialCacheRef = useRef<any>(null);
	const startMarkedRef = useRef(false);
	if (!initialCacheRef.current) {
		const initialDayKey = formatDayKey(new Date());
		const initialOwnProfissionalId = user?.profissional_id || "";
		const initialAppointmentFilters =
			initialOwnProfissionalId ? { profissional_id: initialOwnProfissionalId } : {};
		const cachedAppointments = getCachedAppointmentsForDay(
			initialDayKey,
			initialAppointmentFilters,
		);
		initialCacheRef.current = {
			dayKey: initialDayKey,
			appointments: cachedAppointments,
			profile: getCachedProfile(),
			profissionais: getCachedProfissionais(),
			services: getCachedServices(),
			products: getCachedProducts(),
			paymentMethods: getCachedPaymentMethods(),
		};
	}
	if (!startMarkedRef.current) {
		startMarkedRef.current = true;
		markStartupMetric("app-page:start", { route: "/app" });
	}
	return initialCacheRef.current;
}
