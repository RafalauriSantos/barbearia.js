export function scheduleIdleTask(callback: () => void) {
	if (typeof window !== "undefined" && "requestIdleCallback" in window) {
		const id = (window as any).requestIdleCallback(callback, { timeout: 1500 });
		return () => (window as any).cancelIdleCallback?.(id);
	}
	const id = setTimeout(callback, 0);
	return () => clearTimeout(id);
}
