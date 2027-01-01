const ProfissionaisRepository = require("../repositories/profissionaisRepository");
const AuthRepository = require("../repositories/authRepository");
const InvitesService = require("./invitesService");
const AuditService = require("./auditService");
import { AppError } from "../lib/errors";

function assertAdmin(user: any) {
	if (!user?.negocio_id) {
		throw new AppError(
			403,
			"NEGOCIO_CONTEXT_REQUIRED",
			"Usuario sem negocio vinculado.",
		);
	}

	if (user.role !== "admin") {
		throw new AppError(
			403,
			"PROFISSIONAIS_FORBIDDEN",
			"Apenas administradores podem listar profissionais.",
		);
	}
}

export async function listProfissionais(user: any) {
	assertAdmin(user);
	return ProfissionaisRepository.findAllByNegocio(user.negocio_id);
}

export async function createProfissional(payload: Record<string, any>, user: any) {
	assertAdmin(user);

	const profissional = await ProfissionaisRepository.create({
		negocioId: user.negocio_id,
		nome: payload.nome,
		email: payload.email,
		comissao_percent: payload.comissao_percent,
	});

	await AuditService.logResourceChange({
		action: "PROFISSIONAL_CREATED",
		resourceType: "profissional",
		resourceId: profissional.id,
		user,
		newValues: { nome: profissional.nome, email: profissional.email, comissao_percent: profissional.comissao_percent },
	});

	if (payload.send_invite && payload.email) {
		const invite = await InvitesService.createProfissionalInvite(
			profissional.id,
			{ email: payload.email },
			user,
		);
		return { ...profissional, convite_pendente: invite.invite, inviteUrl: invite.inviteUrl };
	}

	return profissional;
}

export async function updateProfissional(id: string, payload: Record<string, any>, user: any) {
	assertAdmin(user);
	const existing = await ProfissionaisRepository.findByIdInNegocio(
		id,
		user.negocio_id,
	);
	if (!existing) throw new AppError(404, "NOT_FOUND", "Profissional nao encontrado.");

	const updated = await ProfissionaisRepository.update(id, user.negocio_id, payload);

	const action =
		payload.comissao_percent !== undefined && payload.comissao_percent !== existing.comissao_percent ?
			"COMMISSION_CHANGED"
		:	"PROFISSIONAL_UPDATED";

	await AuditService.logResourceChange({
		action,
		resourceType: "profissional",
		resourceId: id,
		user,
		oldValues: { nome: existing.nome, email: existing.email, comissao_percent: existing.comissao_percent },
		newValues: { nome: updated.nome, email: updated.email, comissao_percent: updated.comissao_percent },
	});

	return updated;
}

export async function deleteProfissional(id: string, user: any) {
	assertAdmin(user);
	const existing = await ProfissionaisRepository.findByIdInNegocio(
		id,
		user.negocio_id,
	);
	if (!existing) throw new AppError(404, "NOT_FOUND", "Profissional nao encontrado.");

	if (existing.cargo === "dono") {
		throw new AppError(
			400,
			"CANNOT_DELETE_OWNER",
			"Nao e permitido remover o proprietario do negocio.",
		);
	}

	if (existing.usuario_id) {
		const linkedUser = await AuthRepository.findById(existing.usuario_id);
		if (linkedUser) {
			const nextVersion = Number(linkedUser.token_version || 1) + 1;
			await AuthRepository.updateTokenVersion(existing.usuario_id, nextVersion);
		}
	}

	const appointmentsCount = await ProfissionaisRepository.countAppointments(id);

	if (appointmentsCount > 0) {
		await ProfissionaisRepository.deletePendingInvites(id, user.negocio_id);
		await ProfissionaisRepository.update(id, user.negocio_id, { ativo: false });

		await AuditService.logResourceChange({
			action: "PROFISSIONAL_DISABLED",
			resourceType: "profissional",
			resourceId: id,
			user,
			oldValues: { ativo: true },
			newValues: { ativo: false },
		});

		return { success: true, mode: "soft", message: "Profissional inativado com sucesso." };
	} else {
		await ProfissionaisRepository.deletePendingInvites(id, user.negocio_id);
		await ProfissionaisRepository.hardDelete(id, user.negocio_id);

		await AuditService.logResourceChange({
			action: "PROFISSIONAL_DELETED",
			resourceType: "profissional",
			resourceId: id,
			user,
			oldValues: { nome: existing.nome, email: existing.email },
		});

		return { success: true, mode: "hard", message: "Profissional excluido com sucesso." };
	}
}

if (typeof module !== "undefined" && module.exports) { module.exports = {
	listProfissionais,
	createProfissional,
	updateProfissional,
	deleteProfissional,
}; }
export default {
	listProfissionais,
	createProfissional,
	updateProfissional,
	deleteProfissional,
};
