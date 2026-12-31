import supabase from "../lib/supabase";

export interface ApiProfissionalRow {
	id: string;
	nome: string;
	name: string;
	cargo: string;
	active: boolean;
	ativo: boolean;
	foto_url: string | null;
	photo_url: string | null;
	comissao_percent: number;
	email: string | null;
	negocio_id: string;
	usuario_id: string | null;
	convite_pendente?: any;
	access_status: string;
}

async function attachPendingInvites(profissionais: any[]) {
	if (!profissionais.length) return profissionais;

	const ids = profissionais.map((profissional) => profissional.id);
	const { data, error } = await supabase
		.from("convites_profissionais")
		.select("id,profissional_id,email,expira_em,aceito_em,revogado_em,criado_em")
		.in("profissional_id", ids)
		.is("aceito_em", null)
		.is("revogado_em", null)
		.gte("expira_em", new Date().toISOString())
		.order("criado_em", { ascending: false });

	if (error) throw error;

	const inviteByProfissional = new Map();
	for (const invite of data || []) {
		if (!inviteByProfissional.has(invite.profissional_id)) {
			inviteByProfissional.set(invite.profissional_id, invite);
		}
	}

	return profissionais.map((profissional) => {
		const invite = inviteByProfissional.get(profissional.id);
		return {
			...profissional,
			convite_pendente: invite ?
				{
					id: invite.id,
					email: invite.email,
					expira_em: invite.expira_em,
				}
			:	null,
			access_status:
				profissional.usuario_id ? "ativo"
				: invite ? "convite_pendente"
				: "sem_acesso",
		};
	});
}

function toApi(row: any): ApiProfissionalRow | null {
	if (!row) return null;
	return {
		id: row.id,
		nome: row.nome,
		name: row.nome,
		cargo: row.cargo,
		active: row.ativo,
		ativo: row.ativo,
		foto_url: row.foto_url || null,
		photo_url: row.foto_url || null,
		comissao_percent: Number(row.comissao_percent || 0),
		email: row.email || null,
		negocio_id: row.negocio_id,
		usuario_id: row.usuario_id || null,
		convite_pendente: row.convite_pendente || null,
		access_status: row.access_status || (row.usuario_id ? "ativo" : "sem_acesso"),
	};
}

export async function findAllByNegocio(negocioId: string): Promise<ApiProfissionalRow[]> {
	const { data, error } = await supabase
		.from("profissionais")
		.select(
			"id,nome,foto_url,cargo,ativo,comissao_percent,email,negocio_id,usuario_id",
		)
		.eq("negocio_id", negocioId)
		.eq("ativo", true)
		.order("nome", { ascending: true });
	if (error) throw error;
	return attachPendingInvites((data || []).map(toApi));
}

export async function findByIdInNegocio(id: string, negocioId: string): Promise<ApiProfissionalRow | null> {
	const { data, error } = await supabase
		.from("profissionais")
		.select(
			"id,nome,foto_url,cargo,ativo,comissao_percent,email,negocio_id,usuario_id",
		)
		.eq("id", id)
		.eq("negocio_id", negocioId)
		.eq("ativo", true)
		.maybeSingle();
	if (error && error.code !== "PGRST116") throw error;
	return toApi(data);
}

export async function create({ negocioId, nome, email, comissao_percent }: { negocioId: string; nome: string; email?: string | null; comissao_percent?: number }): Promise<ApiProfissionalRow | null> {
	const { data, error } = await supabase
		.from("profissionais")
		.insert({
			negocio_id: negocioId,
			nome,
			email: email || null,
			comissao_percent: comissao_percent ?? 50,
			ativo: true,
		})
		.select(
			"id,nome,foto_url,cargo,ativo,comissao_percent,email,negocio_id,usuario_id",
		)
		.single();
	if (error) throw error;
	return toApi(data);
}

export async function update(id: string, negocioId: string, updates: Record<string, any>): Promise<ApiProfissionalRow | null> {
	const row: Record<string, any> = {};
	if (updates.nome !== undefined) row.nome = updates.nome;
	if (updates.email !== undefined) row.email = updates.email || null;
	if (updates.comissao_percent !== undefined) {
		row.comissao_percent = updates.comissao_percent;
	}
	if (updates.ativo !== undefined) row.ativo = updates.ativo;

	const { data, error } = await supabase
		.from("profissionais")
		.update(row)
		.eq("id", id)
		.eq("negocio_id", negocioId)
		.select(
			"id,nome,foto_url,cargo,ativo,comissao_percent,email,negocio_id,usuario_id",
		)
		.single();
	if (error) throw error;
	return toApi(data);
}

export async function linkUser(id: string, negocioId: string, userId: string, email?: string): Promise<ApiProfissionalRow | null> {
	const { data, error } = await supabase
		.from("profissionais")
		.update({
			usuario_id: userId,
			...(email ? { email } : {}),
		})
		.eq("id", id)
		.eq("negocio_id", negocioId)
		.is("usuario_id", null)
		.select(
			"id,nome,foto_url,cargo,ativo,comissao_percent,email,negocio_id,usuario_id",
		)
		.maybeSingle();
	if (error && error.code !== "PGRST116") throw error;
	return toApi(data);
}

export async function countAppointments(profissionalId: string): Promise<number> {
	const { count, error } = await supabase
		.from("agendamentos")
		.select("id", { count: "exact", head: true })
		.eq("profissional_id", profissionalId);
	if (error) throw error;
	return count || 0;
}

export async function hardDelete(id: string, negocioId: string): Promise<void> {
	const { error } = await supabase
		.from("profissionais")
		.delete()
		.eq("id", id)
		.eq("negocio_id", negocioId);
	if (error) throw error;
}

export async function deletePendingInvites(profissionalId: string, negocioId?: string): Promise<void> {
	let query = supabase
		.from("convites_profissionais")
		.delete()
		.eq("profissional_id", profissionalId)
		.is("aceito_em", null);

	if (negocioId) {
		query = query.eq("negocio_id", negocioId);
	}

	const { error } = await query;
	if (error) throw error;
}

if (typeof module !== "undefined" && module.exports) { module.exports = {
	findAllByNegocio,
	findByIdInNegocio,
	create,
	update,
	linkUser,
	countAppointments,
	hardDelete,
	deletePendingInvites,
}; }
export default {
	findAllByNegocio,
	findByIdInNegocio,
	create,
	update,
	linkUser,
	countAppointments,
	hardDelete,
	deletePendingInvites,
};
