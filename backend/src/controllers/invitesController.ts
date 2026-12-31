const InvitesService = require("../services/invitesService");
const { validateAcceptInvite } = require("../validators/invites.schema");

function toPublicUser(user: any) {
	return {
		id: user.id,
		nome: user.nome || user.name || "",
		email: user.email,
		role: user.role || "profissional",
		negocio_id: user.negocio_id || null,
		profissional_id: user.profissional_id || null,
	};
}

export async function get(request: any, reply: any) {
	const invite = await InvitesService.getInviteByToken(request.params.token);
	return reply.send(invite);
}

export async function accept(request: any, reply: any) {
	const payload = validateAcceptInvite(request.body);
	const session = await InvitesService.acceptInvite(request.params.token, payload);
	return reply.send({
		accessToken: session.accessToken,
		refreshToken: session.refreshToken,
		user: toPublicUser(session.user),
	});
}

if (typeof module !== "undefined" && module.exports) { module.exports = {
	get,
	accept,
}; }
export default {
	get,
	accept,
};
