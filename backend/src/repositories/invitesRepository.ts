import supabase from "../lib/supabase";

function toApi(row: any) {
	if (!row) return null;
	return {
		id: row.id,
		negocio_id: row.negocio_id,
		profissional_id: row.profissional_id,
		email: row.email,
		token_hash: row.token_hash,
		expira_em: row.expira_em,
		aceito_em: row.aceito_em,
		revogado_em: row.revogado_em,
		criado_por_usuario_id: row.criado_por_usuario_id,
		criado_em: row.criado_em,
		profissional: row.profissionais || null,
		negocio: row.negocios || null,
	};
}

export async function revokePendingForProfissional(profissionalId: string): Promise<void> {
	const { error } = await supabase
		.from("convites_profissionais")
		.update({ revogado_em: new Date().toISOString() })
		.eq("profissional_id", profissionalId)
		.is("aceito_em", null)
		.is("revogado_em", null);
	if (error) throw error;
}

export async function create({
	negocioId,
	profissionalId,
	email,
	tokenHash,
	expiresAt,
	createdByUserId,
}: {
	negocioId: string;
	profissionalId: string;
	email: string;
	tokenHash: string;
	expiresAt: string;
	createdByUserId?: string;
}) {
	const { data, error } = await supabase
		.from("convites_profissionais")
		.insert({
			negocio_id: negocioId,
			profissional_id: profissionalId,
			email,
			token_hash: tokenHash,
			expira_em: expiresAt,
			criado_por_usuario_id: createdByUserId,
		})
		.select("*, profissionais(id,nome,email,usuario_id,negocio_id), negocios(id,nome,termos)")
		.single();
	if (error) throw error;
	return toApi(data);
}

export async function findByTokenHash(tokenHash: string) {
	const { data, error } = await supabase
		.from("convites_profissionais")
		.select("*, profissionais(id,nome,email,usuario_id,negocio_id), negocios(id,nome)")
		.eq("token_hash", tokenHash)
		.maybeSingle();
	if (error && error.code !== "PGRST116") throw error;
	return toApi(data);
}

export async function markAccepted(id: string) {
	const { data, error } = await supabase
		.from("convites_profissionais")
		.update({ aceito_em: new Date().toISOString() })
		.eq("id", id)
		.select("*, profissionais(id,nome,email,usuario_id,negocio_id), negocios(id,nome)")
		.single();
	if (error) throw error;
	return toApi(data);
}

if (typeof module !== "undefined" && module.exports) { module.exports = {
	revokePendingForProfissional,
	create,
	findByTokenHash,
	markAccepted,
}; }
export default {
	revokePendingForProfissional,
	create,
	findByTokenHash,
	markAccepted,
};
