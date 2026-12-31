import supabase from "../lib/supabase";

export interface ApiExpense {
	id: string;
	name: string;
	value: number;
	date: string;
	negocio_id: string;
}

function toApi(row: any): ApiExpense {
	return {
		id: row.id,
		name: row.descricao,
		value: Number(row.valor || 0),
		date: row.data,
		negocio_id: row.negocio_id,
	};
}

function toDatabase(payload: Record<string, any>): Record<string, any> {
	return {
		...(payload.name !== undefined ? { descricao: payload.name } : {}),
		...(payload.value !== undefined ? { valor: Number(payload.value) } : {}),
		...(payload.date !== undefined ? { data: payload.date } : {}),
	};
}

export async function findAll({
	date,
	startDate,
	endDate,
	negocioId,
}: {
	date?: string;
	startDate?: string;
	endDate?: string;
	negocioId: string;
}): Promise<ApiExpense[]> {
	let query = supabase
		.from("despesas")
		.select("*")
		.eq("negocio_id", negocioId);
	if (date) query = query.eq("data", date);
	if (!date && startDate) query = query.gte("data", startDate);
	if (!date && endDate) query = query.lte("data", endDate);

	const { data, error } = await query.order("data", { ascending: true });
	if (error) throw error;
	return (data || []).map(toApi);
}

export async function findById(id: string, { negocioId }: { negocioId: string }): Promise<ApiExpense | null> {
	const { data, error } = await supabase
		.from("despesas")
		.select("*")
		.eq("id", id)
		.eq("negocio_id", negocioId)
		.single();
	if (error && error.code !== "PGRST116") throw error;
	return data ? toApi(data) : null;
}

export async function create(
	payload: { name: string; value: number; date: string },
	{ negocioId }: { negocioId: string },
): Promise<ApiExpense> {
	const row = {
		negocio_id: negocioId,
		descricao: payload.name,
		valor: Number(payload.value || 0),
		data: payload.date,
	};
	const { data, error } = await supabase
		.from("despesas")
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
): Promise<ApiExpense> {
	const { data, error } = await supabase
		.from("despesas")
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
		.from("despesas")
		.delete()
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
