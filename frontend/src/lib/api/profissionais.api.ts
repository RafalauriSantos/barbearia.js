import { apiClient } from "./client";

export interface ApiProfissional {
	id: string;
	name: string;
	nome: string;
	cargo: string;
	active: boolean;
	comissao_percent: number;
	email: string;
	photo_url: string;
	foto_url: string;
	negocio_id?: string;
	usuario_id?: string | null;
	convite_pendente?: any;
	access_status: string;
	inviteUrl?: string;
}

function normalizeProfissional(raw: any): ApiProfissional {
	return {
		id: raw.id,
		name: raw.name || raw.nome || "",
		nome: raw.nome || raw.name || "",
		cargo: raw.cargo || "profissional",
		active: raw.active ?? raw.ativo ?? true,
		comissao_percent: Number(raw.comissao_percent || 0),
		email: raw.email || "",
		photo_url: raw.photo_url || raw.foto_url || "",
		foto_url: raw.foto_url || raw.photo_url || "",
		negocio_id: raw.negocio_id,
		usuario_id: raw.usuario_id || null,
		convite_pendente: raw.convite_pendente || null,
		access_status: raw.access_status || (raw.usuario_id ? "ativo" : "sem_acesso"),
		inviteUrl: raw.inviteUrl,
	};
}

export async function listProfissionais(): Promise<ApiProfissional[]> {
	const response = await apiClient.get("/profissionais");
	return response.data.map(normalizeProfissional);
}

export async function createProfissional(payload: Record<string, any>): Promise<ApiProfissional> {
	const response = await apiClient.post("/profissionais", payload);
	return normalizeProfissional(response.data);
}

export async function updateProfissional(id: string, payload: Record<string, any>): Promise<ApiProfissional> {
	const response = await apiClient.patch(`/profissionais/${id}`, payload);
	return normalizeProfissional(response.data);
}

export async function inviteProfissional(id: string, payload?: Record<string, any>): Promise<any> {
	const response = await apiClient.post(`/profissionais/${id}/invite`, payload);
	return response.data;
}

export async function removeProfissional(id: string): Promise<any> {
	const response = await apiClient.delete(`/profissionais/${id}`);
	return response.data;
}
