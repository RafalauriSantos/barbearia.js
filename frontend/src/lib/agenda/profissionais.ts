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

export function isOwnProfissional(profissional?: any, user?: any): boolean {
	if (!profissional || !user) return false;

	if (user.profissional_id && profissional.id === user.profissional_id) return true;
	if (user.id && profissional.usuario_id === user.id) return true;
	if (user.id && profissional.id === user.id) return true;

	const profissionalEmail = normalizeText(profissional.email);
	const userEmail = normalizeText(user.email);
	if (profissionalEmail && userEmail && profissionalEmail === userEmail) return true;

	const nomeProfissional = normalizeText(profissional.name || profissional.nome);
	const userName = normalizeText(user.nome || user.name);
	return Boolean(nomeProfissional && userName && nomeProfissional === userName);
}
