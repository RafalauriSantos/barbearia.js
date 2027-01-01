import supabase from "../lib/supabase";
import { randomUUID } from "crypto";
const { env } = require("../config/env");

function getDisplayName(row: any): string {
	return row.nome || row.email?.split("@")[0] || "Dono";
}

async function findProfissionalByUserId(userId: string, negocioId?: string) {
	let query = supabase
		.from("profissionais")
		.select("id, negocio_id")
		.eq("usuario_id", userId)
		.eq("ativo", true);

	if (negocioId) {
		query = query.eq("negocio_id", negocioId);
	}

	const { data, error } = await query.maybeSingle();
	if (error && error.code !== "PGRST116") throw error;
	return data || null;
}

async function createOwnerProfissional(user: any, negocioId: string) {
	const { data, error } = await supabase
		.from("profissionais")
		.insert({
			negocio_id: negocioId,
			usuario_id: user.id,
			email: user.email,
			nome: getDisplayName(user),
			cargo: "dono",
			comissao_percent: 0,
			ativo: true,
		})
		.select("id, negocio_id")
		.single();
	if (error) throw error;
	return data;
}

async function linkExistingOwnerProfissional(user: any, negocioId: string) {
	const { data, error } = await supabase
		.from("profissionais")
		.select("id,nome,email,usuario_id")
		.eq("negocio_id", negocioId)
		.eq("ativo", true);
	if (error) throw error;

	const rows = data || [];
	const userEmail = String(user.email || "").trim().toLowerCase();
	const userName = getDisplayName(user).trim().toLowerCase();
	const unlinkedRows = rows.filter((row: any) => !row.usuario_id);
	const candidate =
		unlinkedRows.find(
			(row: any) => row.email && row.email.trim().toLowerCase() === userEmail,
		) ||
		unlinkedRows.find(
			(row: any) => row.nome && row.nome.trim().toLowerCase() === userName,
		) ||
		(unlinkedRows.length === 1 ? unlinkedRows[0] : null);

	if (!candidate) return null;

	const { data: linked, error: linkError } = await supabase
		.from("profissionais")
		.update({
			usuario_id: user.id,
			email: candidate.email || user.email,
			cargo: candidate.cargo || "dono",
		})
		.eq("id", candidate.id)
		.eq("negocio_id", negocioId)
		.is("usuario_id", null)
		.select("id, negocio_id")
		.maybeSingle();
	if (linkError && linkError.code !== "PGRST116") throw linkError;
	return linked || null;
}

async function ensureOwnerProfissional(user: any, negocioId: string) {
	const linkedProfissional = await findProfissionalByUserId(user.id, negocioId);
	if (linkedProfissional) return linkedProfissional;

	const legacyProfissional = await linkExistingOwnerProfissional(user, negocioId);
	if (legacyProfissional) return legacyProfissional;

	return createOwnerProfissional(user, negocioId);
}

async function ensureOwnerWorkspace(user: any) {
	const { data: existingNegocio, error: findError } = await supabase
		.from("negocios")
		.select("id")
		.eq("usuario_dono_id", user.id)
		.maybeSingle();
	if (findError && findError.code !== "PGRST116") throw findError;

	let negocio = existingNegocio;
	if (!negocio) {
		const { data, error } = await supabase
			.from("negocios")
			.insert({
				usuario_dono_id: user.id,
				nome: "Meu Negocio",
			})
			.select("id")
			.single();
		if (error) throw error;
		negocio = data;
	}

	const profissional = await ensureOwnerProfissional(user, negocio.id);
	return { negocio, profissional };
}

function resolveDevUserContext() {
	if (env.NODE_ENV === "production" || !env.DEFAULT_NEGOCIO_ID) {
		return {
			role: "admin",
			negocio_id: null,
			profissional_id: null,
		};
	}

	return {
		role: env.DEFAULT_PROFISSIONAL_ID ? "profissional" : "admin",
		negocio_id: env.DEFAULT_NEGOCIO_ID,
		profissional_id: env.DEFAULT_PROFISSIONAL_ID || null,
	};
}

async function resolveUserContext(user: any) {
	const { data: ownedNegocio, error } = await supabase
		.from("negocios")
		.select("id")
		.eq("usuario_dono_id", user.id)
		.maybeSingle();

	if (error && error.code !== "PGRST116") throw error;

	if (ownedNegocio) {
		const ownedProfissional = await ensureOwnerProfissional(user, ownedNegocio.id);
		return {
			role: "admin",
			negocio_id: ownedNegocio.id,
			profissional_id: ownedProfissional?.id || null,
		};
	}

	const linkedProfissional = await findProfissionalByUserId(user.id);
	if (linkedProfissional) {
		return {
			role: "profissional",
			negocio_id: linkedProfissional.negocio_id,
			profissional_id: linkedProfissional.id,
		};
	}

	return resolveDevUserContext();
}

async function toAuthUser(row: any) {
	if (!row) return null;

	const context = await resolveUserContext(row);
	return {
		...row,
		password_hash: row.senha_hash,
		email_verificado_em: row.email_verificado_em || null,
		role: row.role || context.role,
		negocio_id: row.negocio_id || context.negocio_id,
		profissional_id: row.profissional_id || context.profissional_id,
	};
}

export async function findByEmail(email: string) {
	const { data, error } = await supabase
		.from("usuarios")
		.select("*")
		.eq("email", email)
		.single();
	if (error && error.code !== "PGRST116") throw error;
	return toAuthUser(data);
}

export async function findById(id: string) {
	const { data, error } = await supabase
		.from("usuarios")
		.select("*")
		.eq("id", id)
		.single();
	if (error && error.code !== "PGRST116") throw error;
	return toAuthUser(data);
}

export async function create({
	email,
	password_hash,
	nome,
	email_verificado_em,
	create_workspace,
}: {
	email: string;
	password_hash: string;
	nome?: string;
	email_verificado_em?: string | null;
	create_workspace?: boolean;
}) {
	const row = {
		id: randomUUID(),
		nome: nome || email.split("@")[0],
		email,
		senha_hash: password_hash,
		...(email_verificado_em ? { email_verificado_em } : {}),
	};
	const { data, error } = await supabase
		.from("usuarios")
		.insert(row)
		.select()
		.single();
	if (error) throw error;

	if (create_workspace) {
		await ensureOwnerWorkspace(data);
	}

	return toAuthUser(data);
}

export async function markEmailVerified(userId: string) {
	const { data, error } = await supabase
		.from("usuarios")
		.update({ email_verificado_em: new Date().toISOString() })
		.eq("id", userId)
		.select()
		.single();
	if (error) throw error;
	return toAuthUser(data);
}

export async function updatePassword(
	userId: string,
	password_hash: string,
	{ markEmailVerified = false, tokenVersion }: { markEmailVerified?: boolean; tokenVersion?: number } = {},
) {
	const updates: Record<string, any> = {
		senha_hash: password_hash,
		...(markEmailVerified ?
			{ email_verificado_em: new Date().toISOString() }
		:	{}),
		...(tokenVersion !== undefined ? { token_version: tokenVersion } : {}),
	};

	try {
		const { data, error } = await supabase
			.from("usuarios")
			.update({
				...updates,
				tentativas_login_falhas: 0,
				bloqueado_ate: null,
			})
			.eq("id", userId)
			.select()
			.single();

		if (error) {
			if (error.code === "PGRST204" || (error.message && error.message.includes("column"))) {
				const { data: fallbackData, error: fallbackError } = await supabase
					.from("usuarios")
					.update(updates)
					.eq("id", userId)
					.select()
					.single();
				if (fallbackError) throw fallbackError;
				return toAuthUser(fallbackData);
			}
			throw error;
		}
		return toAuthUser(data);
	} catch (err) {
		const { data: fallbackData, error: fallbackError } = await supabase
			.from("usuarios")
			.update(updates)
			.eq("id", userId)
			.select()
			.single();
		if (fallbackError) throw fallbackError;
		return toAuthUser(fallbackData);
	}
}

export async function updateTokenVersion(userId: string, version: number) {
	const { data, error } = await supabase
		.from("usuarios")
		.update({ token_version: version })
		.eq("id", userId)
		.select()
		.single();
	if (error) throw error;
	return toAuthUser(data);
}

export async function logFailedLoginAndCount(email: string, ipAddress: string, windowSeconds?: number) {
	const { data, error } = await supabase.rpc("incrementar_tentativas_login", {
		p_email: email,
		p_ip: ipAddress,
		p_window_seconds: windowSeconds || 900,
	});
	if (error) throw error;
	return data;
}

export async function getFailedLogins(email: string, ipAddress: string, windowMs: number) {
	const limitTime = new Date(Date.now() - windowMs).toISOString();
	const { data, error } = await supabase
		.from("login_attempts")
		.select("*")
		.eq("email", email)
		.eq("ip_address", ipAddress)
		.gte("criado_em", limitTime)
		.order("criado_em", { ascending: false });
	if (error) throw error;
	return data || [];
}

export async function clearFailedLogins(email: string, ipAddress: string): Promise<void> {
	const { error } = await supabase
		.from("login_attempts")
		.delete()
		.eq("email", email)
		.eq("ip_address", ipAddress);
	if (error) throw error;
}

export async function logRegistrationAndCount(ipAddress: string, windowSeconds?: number) {
	const { data, error } = await supabase.rpc("incrementar_tentativas_registro", {
		p_ip: ipAddress,
		p_window_seconds: windowSeconds || 3600,
	});
	if (error) throw error;
	return data;
}

export async function recordUserFailedLogin(email: string, maxAttempts = 5, lockoutSeconds = 900) {
	const { data, error } = await supabase.rpc("registrar_falha_login_usuario", {
		p_email: email,
		p_max_attempts: maxAttempts,
		p_lockout_seconds: lockoutSeconds,
	});
	if (error) throw error;
	return data;
}

export async function resetUserFailedLogin(userId: string): Promise<void> {
	const { error } = await supabase.rpc("resetar_falhas_login_usuario", {
		p_user_id: userId,
	});
	if (error) throw error;
}

if (typeof module !== "undefined" && module.exports) { module.exports = {
	findByEmail,
	findById,
	create,
	markEmailVerified,
	updatePassword,
	updateTokenVersion,
	logFailedLoginAndCount,
	getFailedLogins,
	clearFailedLogins,
	logRegistrationAndCount,
	recordUserFailedLogin,
	resetUserFailedLogin,
}; }
export default {
	findByEmail,
	findById,
	create,
	markEmailVerified,
	updatePassword,
	updateTokenVersion,
	logFailedLoginAndCount,
	getFailedLogins,
	clearFailedLogins,
	logRegistrationAndCount,
	recordUserFailedLogin,
	resetUserFailedLogin,
};
