import supabase from "../lib/supabase";
const { getDefaultNegocioId } = require("../lib/tenant");

const TABLES = [
	"cliente_usos",
	"lista_espera",
	"contas_receber",
	"contas_pagar_fornecedores",
	"agendamentos",
	"despesas",
	"clientes",
	"produtos",
	"servicos",
];

export async function reset(): Promise<boolean> {
	const negocioId = getDefaultNegocioId();

	const { data: appointments, error: appointmentsError } = await supabase
		.from("agendamentos")
		.select("id")
		.eq("negocio_id", negocioId);
	if (appointmentsError) throw appointmentsError;

	const appointmentIds = (appointments || []).map((appointment: { id: string }) => appointment.id);

	if (appointmentIds.length > 0) {
		for (const table of ["agendamento_produtos", "agendamento_servicos"]) {
			const { error } = await supabase
				.from(table)
				.delete()
				.in("agendamento_id", appointmentIds);
			if (error) throw error;
		}
	}

	for (const table of TABLES.slice(0, 6)) {
		const { error } = await supabase
			.from(table)
			.delete()
			.eq("negocio_id", negocioId);
		if (error) throw error;
	}

	for (const table of TABLES.slice(6)) {
		const { error } = await supabase
			.from(table)
			.update({ ativo: false })
			.eq("negocio_id", negocioId);
		if (error) throw error;
	}

	return true;
}

if (typeof module !== "undefined" && module.exports) { module.exports = { reset }; }
export default { reset };
