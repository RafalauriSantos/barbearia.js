import supabase from "../lib/supabase";

function toNumber(value: any): number {
	const numeric = Number(value || 0);
	return Number.isFinite(numeric) ? numeric : 0;
}

function addDays(dayKey?: string | null, days?: number): string | null {
	if (!dayKey) return null;
	const [year, month, day] = String(dayKey).split("-").map(Number);
	if (!year || !month || !day) return null;
	const date = new Date(year, month - 1, day);
	date.setDate(date.getDate() + Number(days || 0));
	const yyyy = date.getFullYear();
	const mm = String(date.getMonth() + 1).padStart(2, "0");
	const dd = String(date.getDate()).padStart(2, "0");
	return `${yyyy}-${mm}-${dd}`;
}

function parsePreferredTime(observacoes?: string | null): string | null {
	if (!observacoes) return null;
	const match = String(observacoes).match(/\[horario_fixo:(\d{2}:\d{2})\]/);
	return match ? match[1] : null;
}

function cleanNotes(observacoes?: string | null): string {
	if (!observacoes) return "";
	return String(observacoes)
		.replace(/\[horario_fixo:\d{2}:\d{2}\]/g, "")
		.trim();
}

function todayInSaoPaulo(): string {
	return new Intl.DateTimeFormat("en-CA", {
		timeZone: "America/Sao_Paulo",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(new Date());
}

function sortCuts(cuts: any[] = []): any[] {
	return [...cuts].sort((first, second) => {
		return String(second.data).localeCompare(String(first.data));
	});
}

function toCutApi(row: any) {
	const appointment = row.agendamentos || null;
	return {
		id: row.id,
		client_id: row.cliente_id,
		date: row.data,
		paid: Boolean(row.pago),
		status:
			appointment?.status_pagamento === "pago" ? "paid"
			: appointment?.status_pagamento === "fiado" ? "fiado"
			: "normal",
		value: toNumber(row.valor),
		time: appointment?.hora ? String(appointment.hora).slice(0, 5) : null,
		agendamento_id: row.agendamento_id || null,
		payment_method_id: appointment?.forma_pagamento_id || null,
		payment_date: appointment?.data_pagamento || null,
		due_date: appointment?.prazo_fiado_data || null,
		notes: cleanNotes(row.observacoes),
		created_at: row.criado_em,
	};
}

function toClientApi(row: any) {
	const cuts = sortCuts(row.cliente_usos || []).map(toCutApi);
	const cutsCount = cuts.length;
	const paidCutsCount = cuts.filter((cut) => cut.paid).length;
	const pendingPaymentCount = cuts.filter((cut) => !cut.paid).length;
	const paymentDueValue = cuts.reduce(
		(sum, cut) => sum + (cut.paid ? 0 : toNumber(cut.value)),
		0,
	);
	const lastCutDate = cuts[0]?.date || null;
	const lastCutTime = cuts[0]?.time || null;
	const packageTotalCuts = Number(row.pacote_total_usos || 0);
	const today = todayInSaoPaulo();
	const nextAppointment = (row.agendamentos || [])
		.filter(
			(appointment: any) =>
				appointment.status_atendimento !== "cancelado" &&
				String(appointment.data) >= today,
		)
		.sort((first: any, second: any) =>
			`${first.data} ${first.hora}`.localeCompare(`${second.data} ${second.hora}`),
		)[0];
	const nextApptTime = nextAppointment ? String(nextAppointment.hora || "").slice(0, 5) : null;
	const parsedPreferredTime = parsePreferredTime(row.observacoes);
	const preferredTime = parsedPreferredTime || lastCutTime || nextApptTime || "17:30";

	return {
		id: row.id,
		name: row.nome,
		phone: row.telefone || "",
		profissional_id: row.profissional_id || null,
		profissional_name: row.profissionais?.nome || "",
		notes: cleanNotes(row.observacoes),
		preferred_time: preferredTime,
		last_cut_time: lastCutTime,
		active: Boolean(row.ativo),
		interval_days: Number(row.intervalo_dias || 7),
		package_total_cuts: packageTotalCuts,
		cuts,
		cuts_count: cutsCount,
		paid_cuts_count: paidCutsCount,
		pending_payment_count: pendingPaymentCount,
		remaining_cuts:
			packageTotalCuts > 0 ? Math.max(packageTotalCuts - cutsCount, 0) : 0,
		payment_due_value: paymentDueValue,
		last_cut_date: lastCutDate,
		next_due_date:
			lastCutDate ? addDays(lastCutDate, Number(row.intervalo_dias || 7)) : null,
		next_appointment:
			nextAppointment ?
				{
					id: nextAppointment.id,
					date: nextAppointment.data,
					time: String(nextAppointment.hora || "").slice(0, 5),
				}
			: null,
		created_at: row.criado_em,
		updated_at: row.atualizado_em,
	};
}

function toWaitlistApi(row: any) {
	return {
		id: row.id,
		name: row.nome,
		phone: row.telefone || "",
		profissional_id: row.profissional_id || null,
		profissional_name: row.profissionais?.nome || "",
		preference: row.preferencia || "",
		notes: cleanNotes(row.observacoes),
		status: row.status,
		created_at: row.criado_em,
		updated_at: row.atualizado_em,
	};
}

function toClientDatabase(payload: Record<string, any>) {
	let observacoes = payload.notes !== undefined ? cleanNotes(payload.notes || "") : undefined;
	if (payload.preferred_time) {
		const tag = `[horario_fixo:${String(payload.preferred_time).slice(0, 5)}]`;
		const baseNotes = observacoes !== undefined ? observacoes : "";
		observacoes = baseNotes ? `${baseNotes}\n${tag}` : tag;
	}

	return {
		...(payload.name !== undefined ? { nome: payload.name } : {}),
		...(payload.phone !== undefined ? { telefone: payload.phone || null } : {}),
		...(observacoes !== undefined ? { observacoes } : {}),
		...(payload.active !== undefined ? { ativo: payload.active } : {}),
		...(payload.interval_days !== undefined ?
			{ intervalo_dias: Number(payload.interval_days) }
		:	{}),
		...(payload.package_total_cuts !== undefined ?
			{ pacote_total_usos: Number(payload.package_total_cuts) }
		:	{}),
		...(payload.profissional_id !== undefined ?
			{ profissional_id: payload.profissional_id || null }
		:	{}),
	};
}

function toCutDatabase(payload: Record<string, any>) {
	return {
		...(payload.date !== undefined ? { data: payload.date } : {}),
		...(payload.paid !== undefined ? { pago: payload.paid } : {}),
		...(payload.value !== undefined ? { valor: Number(payload.value || 0) } : {}),
		...(payload.notes !== undefined ? { observacoes: payload.notes || null } : {}),
		...(payload.agendamento_id !== undefined ?
			{ agendamento_id: payload.agendamento_id || null }
		: 	{}),
	};
}

function toWaitlistDatabase(payload: Record<string, any>) {
	return {
		...(payload.name !== undefined ? { nome: payload.name } : {}),
		...(payload.phone !== undefined ? { telefone: payload.phone || null } : {}),
		...(payload.preference !== undefined ?
			{ preferencia: payload.preference || null }
		:	{}),
		...(payload.notes !== undefined ? { observacoes: payload.notes || null } : {}),
		...(payload.status !== undefined ? { status: payload.status } : {}),
		...(payload.profissional_id !== undefined ?
			{ profissional_id: payload.profissional_id || null }
		:	{}),
	};
}

export async function findFixedClients({ negocioId, profissionalId }: { negocioId: string; profissionalId?: string }) {
	let query = supabase
		.from("clientes")
		.select("*, cliente_usos(*,agendamentos(id,hora,status_pagamento,forma_pagamento_id,data_pagamento,prazo_fiado_data)), profissionais(nome), agendamentos(id,data,hora,status_atendimento)")
		.eq("negocio_id", negocioId)
		.eq("ativo", true);
	if (profissionalId) query = query.eq("profissional_id", profissionalId);
	const { data, error } = await query.order("nome", { ascending: true });
	if (error) throw error;
	return (data || []).map(toClientApi);
}

export async function findFixedClientById(id: string, { negocioId, profissionalId }: { negocioId: string; profissionalId?: string }) {
	let query = supabase
		.from("clientes")
		.select("*, cliente_usos(*,agendamentos(id,hora,status_pagamento,forma_pagamento_id,data_pagamento,prazo_fiado_data)), profissionais(nome), agendamentos(id,data,hora,status_atendimento)")
		.eq("id", id)
		.eq("negocio_id", negocioId);
	if (profissionalId) query = query.eq("profissional_id", profissionalId);
	const { data, error } = await query.maybeSingle();
	if (error) throw error;
	return data ? toClientApi(data) : null;
}

export async function createFixedClient(payload: Record<string, any>, { negocioId, profissionalId }: { negocioId: string; profissionalId?: string }) {
	const row = {
		negocio_id: negocioId,
		profissional_id: profissionalId,
		nome: payload.name,
		telefone: payload.phone || null,
		observacoes: payload.notes || null,
		intervalo_dias: Number(payload.interval_days || 15),
		pacote_total_usos: Number(payload.package_total_cuts ?? 4),
		ativo: true,
	};
	const { data, error } = await supabase
		.from("clientes")
		.insert(row)
		.select("*, cliente_usos(*,agendamentos(id,hora,status_pagamento,forma_pagamento_id,data_pagamento,prazo_fiado_data)), profissionais(nome), agendamentos(id,data,hora,status_atendimento)")
		.single();
	if (error) throw error;
	return toClientApi(data);
}

export async function updateFixedClient(id: string, updates: Record<string, any>, { negocioId, profissionalId }: { negocioId: string; profissionalId?: string }) {
	let query = supabase
		.from("clientes")
		.update(toClientDatabase(updates))
		.eq("id", id)
		.eq("negocio_id", negocioId);
	if (profissionalId) query = query.eq("profissional_id", profissionalId);
	const { data, error } = await query
		.select("*, cliente_usos(*,agendamentos(id,hora,status_pagamento,forma_pagamento_id,data_pagamento,prazo_fiado_data)), profissionais(nome), agendamentos(id,data,hora,status_atendimento)")
		.single();
	if (error) throw error;
	return toClientApi(data);
}

export async function removeFixedClient(id: string, { negocioId, profissionalId }: { negocioId: string; profissionalId?: string }) {
	let query = supabase
		.from("clientes")
		.update({ ativo: false })
		.eq("id", id)
		.eq("negocio_id", negocioId);
	if (profissionalId) query = query.eq("profissional_id", profissionalId);
	const { error } = await query;
	if (error) throw error;
	return true;
}

export async function createClientCut(clientId: string, payload: Record<string, any>, { negocioId }: { negocioId: string }) {
	const row = {
		cliente_id: clientId,
		negocio_id: negocioId,
		data: payload.date,
		pago: Boolean(payload.paid),
		valor: Number(payload.value || 0),
		observacoes: payload.notes || null,
		agendamento_id: payload.agendamento_id || null,
	};
	const { data, error } = await supabase
		.from("cliente_usos")
		.insert(row)
		.select("*,agendamentos(id,hora,status_pagamento,forma_pagamento_id,data_pagamento,prazo_fiado_data)")
		.single();
	if (error) throw error;
	return toCutApi(data);
}

export async function findClientCutById(clientId: string, cutId: string, { negocioId }: { negocioId: string }) {
	const { data, error } = await supabase
		.from("cliente_usos")
		.select("*,agendamentos(id,hora,status_pagamento,forma_pagamento_id,data_pagamento,prazo_fiado_data)")
		.eq("id", cutId)
		.eq("cliente_id", clientId)
		.eq("negocio_id", negocioId)
		.maybeSingle();
	if (error) throw error;
	return data ? toCutApi(data) : null;
}

export async function updateClientCut(
	clientId: string,
	cutId: string,
	updates: Record<string, any>,
	{ negocioId }: { negocioId: string },
) {
	const { data, error } = await supabase
		.from("cliente_usos")
		.update(toCutDatabase(updates))
		.eq("id", cutId)
		.eq("cliente_id", clientId)
		.eq("negocio_id", negocioId)
		.select("*,agendamentos(id,hora,status_pagamento,forma_pagamento_id,data_pagamento,prazo_fiado_data)")
		.single();
	if (error) throw error;
	return toCutApi(data);
}

export async function removeClientCut(clientId: string, cutId: string, { negocioId }: { negocioId: string }) {
	const { error } = await supabase
		.from("cliente_usos")
		.delete()
		.eq("id", cutId)
		.eq("cliente_id", clientId)
		.eq("negocio_id", negocioId);
	if (error) throw error;
	return true;
}

export async function findWaitlist({ negocioId, profissionalId }: { negocioId: string; profissionalId?: string }) {
	let query = supabase
		.from("lista_espera")
		.select("*, profissionais(nome)")
		.eq("negocio_id", negocioId)
		.eq("status", "aguardando");
	if (profissionalId) query = query.eq("profissional_id", profissionalId);
	const { data, error } = await query.order("criado_em", { ascending: true });
	if (error) throw error;
	return (data || []).map(toWaitlistApi);
}

export async function createWaitlistEntry(payload: Record<string, any>, { negocioId, profissionalId }: { negocioId: string; profissionalId?: string }) {
	const row = {
		negocio_id: negocioId,
		profissional_id: profissionalId,
		nome: payload.name,
		telefone: payload.phone || null,
		preferencia: payload.preference || null,
		observacoes: payload.notes || null,
		status: payload.status || "aguardando",
	};
	const { data, error } = await supabase
		.from("lista_espera")
		.insert(row)
		.select("*, profissionais(nome)")
		.single();
	if (error) throw error;
	return toWaitlistApi(data);
}

export async function findWaitlistEntryById(id: string, { negocioId, profissionalId }: { negocioId: string; profissionalId?: string }) {
	let query = supabase
		.from("lista_espera")
		.select("*, profissionais(nome)")
		.eq("id", id)
		.eq("negocio_id", negocioId);
	if (profissionalId) query = query.eq("profissional_id", profissionalId);
	const { data, error } = await query.maybeSingle();
	if (error) throw error;
	return data ? toWaitlistApi(data) : null;
}

export async function updateWaitlistEntry(id: string, updates: Record<string, any>, { negocioId, profissionalId }: { negocioId: string; profissionalId?: string }) {
	let query = supabase
		.from("lista_espera")
		.update(toWaitlistDatabase(updates))
		.eq("id", id)
		.eq("negocio_id", negocioId);
	if (profissionalId) query = query.eq("profissional_id", profissionalId);
	const { data, error } = await query.select("*, profissionais(nome)").single();
	if (error) throw error;
	return toWaitlistApi(data);
}

export async function removeWaitlistEntry(id: string, { negocioId, profissionalId }: { negocioId: string; profissionalId?: string }) {
	let query = supabase
		.from("lista_espera")
		.update({ status: "cancelado" })
		.eq("id", id)
		.eq("negocio_id", negocioId);
	if (profissionalId) query = query.eq("profissional_id", profissionalId);
	const { error } = await query;
	if (error) throw error;
	return true;
}

if (typeof module !== "undefined" && module.exports) { module.exports = {
	findFixedClients,
	findFixedClientById,
	createFixedClient,
	updateFixedClient,
	removeFixedClient,
	createClientCut,
	findClientCutById,
	updateClientCut,
	removeClientCut,
	findWaitlist,
	createWaitlistEntry,
	findWaitlistEntryById,
	updateWaitlistEntry,
	removeWaitlistEntry,
}; }
export default {
	findFixedClients,
	findFixedClientById,
	createFixedClient,
	updateFixedClient,
	removeFixedClient,
	createClientCut,
	findClientCutById,
	updateClientCut,
	removeClientCut,
	findWaitlist,
	createWaitlistEntry,
	findWaitlistEntryById,
	updateWaitlistEntry,
	removeWaitlistEntry,
};
