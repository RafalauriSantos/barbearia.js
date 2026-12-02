const AVATAR_COLORS = [
	"#0f766e",
	"#1e3a8a",
	"#7f1d1d",
	"#155e75",
	"#4c1d95",
	"#0f172a",
];

export function getInitials(name?: string | null): string {
	const trimmed = String(name || "").trim();
	if (!trimmed) return "?";
	const parts = trimmed.split(/\s+/).filter(Boolean);
	if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
	return `${parts[0][0] || ""}${parts[parts.length - 1][0] || ""}`.toUpperCase();
}

export function getAvatarColor(index: number): string {
	return AVATAR_COLORS[index % AVATAR_COLORS.length];
}

function normalizeText(value?: string | null): string {
	return String(value || "")
		.trim()
		.toLowerCase();
}

export function isOwnBarber(barber?: any, user?: any): boolean {
	if (!barber || !user) return false;

	if (user.barbeiro_id && barber.id === user.barbeiro_id) return true;
	if (user.id && barber.usuario_id === user.id) return true;
	if (user.id && barber.id === user.id) return true;

	const barberEmail = normalizeText(barber.email);
	const userEmail = normalizeText(user.email);
	if (barberEmail && userEmail && barberEmail === userEmail) return true;

	const barberName = normalizeText(barber.name || barber.nome);
	const userName = normalizeText(user.nome || user.name);
	return Boolean(barberName && userName && barberName === userName);
}
