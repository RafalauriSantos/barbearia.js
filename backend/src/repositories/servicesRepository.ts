import supabase from "../lib/supabase";

export interface ApiServiceItem {
	id: string;
	name: string;
	price: number;
	active: boolean;
	negocio_id: string;
}

function toApi(row: any): ApiServiceItem {
	return {
		id: row.id,
		name: row.nome,
		price: Number(row.preco || 0),
		active: row.ativo,
		negocio_id: row.negocio_id,
	};
}

function toDatabase(payload: Record<string, any>): Record<string, any> {
	return {
		...(payload.name !== undefined ? { nome: payload.name } : {}),
		...(payload.price !== undefined ? { preco: Number(payload.price) } : {}),
		...(payload.active !== undefined ? { ativo: payload.active } : {}),
	};
}

export async function findAll({ negocioId }: { negocioId: string }): Promise<ApiServiceItem[]> {
	const { data, error } = await supabase
		.from("servicos")
		.select("*")
		.eq("negocio_id", negocioId)
		.eq("ativo", true)
		.order("nome", { ascending: true });
	if (error) throw error;
	return (data || []).map(toApi);
}

export async function findById(id: string, { negocioId }: { negocioId: string }): Promise<ApiServiceItem | null> {
	const { data, error } = await supabase
		.from("servicos")
		.select("*")
		.eq("id", id)
		.eq("negocio_id", negocioId)
		.single();
	if (error && error.code !== "PGRST116") throw error;
	return data ? toApi(data) : null;
}

export async function create(
	payload: { name: string; price: number },
	{ negocioId }: { negocioId: string },
): Promise<ApiServiceItem> {
	const row = {
		negocio_id: negocioId,
		nome: payload.name,
		preco: Number(payload.price || 0),
		ativo: true,
	};
	const { data, error } = await supabase
		.from("servicos")
		.insert(row)
		.select()
		.single();
	if (error) throw error;
	return toApi(data);
}

export async function update(
	id: string,
	updates: Record<string, any>,
	{ negocioId }: { negocioId: string },
): Promise<ApiServiceItem> {
	const { data, error } = await supabase
		.from("servicos")
		.update(toDatabase(updates))
		.eq("id", id)
		.eq("negocio_id", negocioId)
		.select()
		.single();
	if (error) throw error;
	return toApi(data);
}

export async function remove(id: string, { negocioId }: { negocioId: string }): Promise<boolean> {
	const { error } = await supabase
		.from("servicos")
		.update({ ativo: false })
		.eq("id", id)
		.eq("negocio_id", negocioId);
	if (error) throw error;
	return true;
}

if (typeof module !== "undefined" && module.exports) { module.exports = {
	findAll,
	findById,
	create,
	update,
	remove,
}; }
export default {
	findAll,
	findById,
	create,
	update,
	remove,
};
