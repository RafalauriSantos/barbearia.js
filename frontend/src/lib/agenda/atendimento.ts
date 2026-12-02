export function formatFiadoLabel(prazoDate?: string | null): string {
	if (!prazoDate) return "";
	const prazo = new Date(prazoDate + "T12:00:00");
	const day = prazo.getDate();
	const month = prazo.getMonth() + 1;
	return `${day}/${month}`;
}

export function getAppointmentSummary(appointment: any): string {
	const services =
		Array.isArray(appointment.services) ? appointment.services : [];
	const products =
		Array.isArray(appointment.products) ? appointment.products : [];
	const serviceNames = services.map((item: any) => item.name).filter(Boolean);
	const productNames = products
		.map((item: any) =>
			item.quantity > 1 ? `${item.quantity}x ${item.name}` : item.name,
		)
		.filter(Boolean);
	const names = [...serviceNames, ...productNames].filter(Boolean);
	if (names.length > 0) return names.join(", ");
	return appointment.service_name || "Atendimento";
}
