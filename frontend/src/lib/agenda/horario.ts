const SLOT_START_MINUTES = 9 * 60;
const SLOT_END_MINUTES = 20 * 60;
const SLOT_STEP_MINUTES = 30;

export function toTimeLabel(totalMinutes: number): string {
	const hours = Math.floor(totalMinutes / 60);
	const minutes = totalMinutes % 60;
	return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function getDefaultTimeSlot(now: Date = new Date()) {
	const nowMinutes = now.getHours() * 60 + now.getMinutes();
	const roundedMinutes =
		Math.ceil(nowMinutes / SLOT_STEP_MINUTES) * SLOT_STEP_MINUTES;
	const clampedMinutes = Math.min(
		Math.max(roundedMinutes, SLOT_START_MINUTES),
		SLOT_END_MINUTES,
	);
	return toTimeLabel(clampedMinutes);
}
