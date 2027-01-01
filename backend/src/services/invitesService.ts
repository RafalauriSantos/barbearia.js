import bcrypt from "bcryptjs";
import crypto from "crypto";
import jwt from "jsonwebtoken";
const { env } = require("../config/env");
import { AppError } from "../lib/errors";
const AuthRepository = require("../repositories/authRepository");
const ProfissionaisRepository = require("../repositories/profissionaisRepository");
const InvitesRepository = require("../repositories/invitesRepository");
const EmailService = require("./emailService");
const AuditService = require("./auditService");

function createToken(): string {
	return crypto.randomBytes(32).toString("hex");
}

function hashToken(token: string): string {
	return crypto.createHash("sha256").update(token).digest("hex");
}

function buildInviteUrl(token: string): string {
	return `${env.APP_URL.replace(/\/$/, "")}/accept-invite?token=${token}`;
}

function toPublicInvite(invite: any) {
	return {
		id: invite.id,
		email: invite.email,
		expira_em: invite.expira_em,
		aceito_em: invite.aceito_em,
		revogado_em: invite.revogado_em,
		profissional: invite.profissional ?
			{
				id: invite.profissional.id,
				nome: invite.profissional.nome,
				email: invite.profissional.email || null,
			}
		:	null,
		negocio: invite.negocio ?
			{
				id: invite.negocio.id,
				nome: invite.negocio.nome,
			}
		:	null,
	};
}

function assertActiveInvite(invite: any) {
	if (!invite) {
		throw new AppError(404, "INVITE_NOT_FOUND", "Convite nao encontrado.");
	}
	if (invite.aceito_em) {
		throw new AppError(400, "INVITE_ALREADY_ACCEPTED", "Convite ja aceito.");
	}
	if (invite.revogado_em) {
		throw new AppError(400, "INVITE_REVOKED", "Convite revogado.");
	}
	if (new Date(invite.expira_em).getTime() < Date.now()) {
		throw new AppError(400, "INVITE_EXPIRED", "Convite expirado.");
	}
}

function createSession(user: any) {
	const version = user.token_version || 1;
	const accessToken = jwt.sign(
		{ userId: user.id, tokenVersion: version },
		env.JWT_SECRET,
		{ expiresIn: "15m" }
	);
	const refreshToken = jwt.sign(
		{ userId: user.id, type: "refresh", tokenVersion: version },
		env.JWT_SECRET,
		{ expiresIn: "30d" }
	);
	return { accessToken, refreshToken };
}

export async function createProfissionalInvite(profissionalId: string, payload: Record<string, any>, user: any, runtimeEnv?: any) {
	if (!user?.negocio_id || user.role !== "admin") {
		throw new AppError(
			403,
			"PROFISSIONAIS_FORBIDDEN",
			"Apenas administradores podem convidar profissionais.",
		);
	}

	const profissional = await ProfissionaisRepository.findByIdInNegocio(
		profissionalId,
		user.negocio_id,
	);
	if (!profissional) throw new AppError(404, "NOT_FOUND", "Profissional nao encontrado.");
	if (profissional.usuario_id) {
		throw new AppError(
			400,
			"PROFISSIONAL_ALREADY_LINKED",
			"Profissional ja possui acesso vinculado.",
		);
	}

	const email = payload.email.trim().toLowerCase();
	await ProfissionaisRepository.update(profissionalId, user.negocio_id, { email });
	await InvitesRepository.revokePendingForProfissional(profissionalId);

	await AuditService.logResourceChange({
		action: "INVITE_REVOKED",
		resourceType: "invite",
		resourceId: profissionalId,
		user,
		metadata: { profissionalId },
	});

	const token = createToken();
	const tokenHash = hashToken(token);
	const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7).toISOString();
	const invite = await InvitesRepository.create({
		negocioId: user.negocio_id,
		profissionalId,
		email,
		tokenHash,
		expiresAt,
		createdByUserId: user.id,
	});
	const inviteUrl = buildInviteUrl(token);

	await AuditService.logResourceChange({
		action: "INVITE_SENT",
		resourceType: "invite",
		resourceId: invite.id,
		user,
		newValues: { email, profissionalId },
	});

	await EmailService.sendProfissionalInviteEmail({
		to: email,
		profissionalName: profissional.nome || profissional.name,
		shopName: invite.negocio?.nome,
		profissionalTermo: invite.negocio?.termos?.profissional?.singular,
		inviteUrl,
	}, runtimeEnv);

	return {
		invite: toPublicInvite(invite),
		inviteUrl,
	};
}

export async function getInviteByToken(token: string) {
	const invite = await InvitesRepository.findByTokenHash(hashToken(token));
	assertActiveInvite(invite);
	return toPublicInvite(invite);
}

export async function acceptInvite(token: string, payload: Record<string, any>) {
	const invite = await InvitesRepository.findByTokenHash(hashToken(token));
	assertActiveInvite(invite);

	if (invite.profissional?.usuario_id) {
		throw new AppError(
			400,
			"PROFISSIONAL_ALREADY_LINKED",
			"Profissional ja possui acesso vinculado.",
		);
	}

	const email = invite.email.trim().toLowerCase();
	let user = await AuthRepository.findByEmail(email);
	if (!user) {
		if (!payload.password) {
			throw new AppError(
				400,
				"PASSWORD_REQUIRED",
				"Informe uma senha para criar o acesso.",
			);
		}
		const password_hash = await bcrypt.hash(payload.password, 10);
		user = await AuthRepository.create({
			email,
			password_hash,
			nome: payload.nome || invite.profissional?.nome || email.split("@")[0],
			email_verificado_em: new Date().toISOString(),
		});
	} else if (!user.email_verificado_em) {
		user = await AuthRepository.markEmailVerified(user.id);
	}

	let linkedProfissional: any;
	try {
		linkedProfissional = await ProfissionaisRepository.linkUser(
			invite.profissional_id,
			invite.negocio_id,
			user.id,
			email,
		);
	} catch (error: any) {
		if (error.code === "23505" || error.message?.includes("idx_profissionais_usuario_unique")) {
			throw new AppError(
				400,
				"USER_ALREADY_LINKED",
				"Este e-mail ja esta vinculado ao acesso de outro profissional.",
			);
		}
		throw error;
	}

	if (!linkedProfissional) {
		throw new AppError(
			400,
			"PROFISSIONAL_ALREADY_LINKED",
			"Profissional ja possui acesso vinculado.",
		);
	}

	await InvitesRepository.markAccepted(invite.id);
	const currentUser = await AuthRepository.findById(user.id);

	return {
		user: currentUser,
		...createSession(currentUser),
	};
}

if (typeof module !== "undefined" && module.exports) { module.exports = {
	createProfissionalInvite,
	getInviteByToken,
	acceptInvite,
}; }
export default {
	createProfissionalInvite,
	getInviteByToken,
	acceptInvite,
};
