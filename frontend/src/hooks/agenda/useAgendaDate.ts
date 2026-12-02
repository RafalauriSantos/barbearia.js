import { useState } from "react";
import { formatDayKey, isToday } from "@/lib/store";

export function useAgendaDate() {
	const [currentDate, setCurrentDate] = useState(new Date());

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

	return {
		currentDate,
		dayKey: formatDayKey(currentDate),
		todaySelected: isToday(currentDate),
		prevDay,
		nextDay,
	};
}
