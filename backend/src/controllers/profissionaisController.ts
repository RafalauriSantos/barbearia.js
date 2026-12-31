const AuthService = require("../services/authService");
const ProfissionaisService = require("../services/profissionaisService");
const InvitesService = require("../services/invitesService");
const {
	validateCreateProfissional,
	validateUpdateProfissional,
	validateInviteProfissional,
} = require("../validators/profissionais.schema");

async function getCurrentUser(request: any) {
	return AuthService.getCurrentUser(request.user.userId);
}

export async function list(request: any, reply: any) {
	const user = await getCurrentUser(request);
	const profissionais = await ProfissionaisService.listProfissionais(user);
	return reply.send(profissionais);
}

export async function create(request: any, reply: any) {
	const user = await getCurrentUser(request);
	const payload = validateCreateProfissional(request.body);
	const profissional = await ProfissionaisService.createProfissional(payload, user);
	return reply.code(201).send(profissional);
}

export async function update(request: any, reply: any) {
	const user = await getCurrentUser(request);
	const payload = validateUpdateProfissional(request.body);
	const profissional = await ProfissionaisService.updateProfissional(request.params.id, payload, user);
	return reply.send(profissional);
}

export async function invite(request: any, reply: any) {
	const user = await getCurrentUser(request);
	const payload = validateInviteProfissional(request.body);
	const invite = await InvitesService.createProfissionalInvite(
		request.params.id,
		payload,
		user,
		request.env,
	);
	return reply.code(201).send(invite);
}

export async function destroy(request: any, reply: any) {
	const user = await getCurrentUser(request);
	const result = await ProfissionaisService.deleteProfissional(request.params.id, user);
	return reply.send(result);
}

if (typeof module !== "undefined" && module.exports) { module.exports = {
	list,
	create,
	update,
	invite,
	destroy,
}; }
export default {
	list,
	create,
	update,
	invite,
	destroy,
};
