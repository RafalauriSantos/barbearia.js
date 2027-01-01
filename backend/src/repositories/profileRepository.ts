import supabase from "../lib/supabase";
import { AppError } from "../lib/errors";
const AvatarStorageService = require("../services/avatarStorageService");

async function findShop(negocioId: string) {
	const { data, error } = await supabase
		.from("negocios")
		.select("*")
		.eq("id", negocioId)
		.maybeSingle();

	if (error && error.code !== "PGRST116") throw error;
	if (!data) {
		throw new AppError(404, "NEGOCIO_NOT_FOUND", "Negocio nao encontrado.");
	}
	return data;
}

async function findProfissional(user: any) {
	if (!user?.profissional_id) return null;

	const { data, error } = await supabase
		.from("profissionais")
		.select("*")
		.eq("id", user.profissional_id)
		.eq("negocio_id", user.negocio_id)
		.maybeSingle();

	if (error && error.code !== "PGRST116") throw error;
	return data || null;
}

function toProfile({ shop, profissional }: { shop: any; profissional: any }) {
	return {
		nomeNegocio: shop?.nome || "",
		termos: shop?.termos || {},
		phone: shop?.telefone || "",
		address: shop?.endereco || "",
		openingTime: shop?.horario_abertura?.slice(0, 5) || "08:00",
		closingTime: shop?.horario_fechamento?.slice(0, 5) || "18:00",
		appointmentDuration: shop?.duracao_atendimento_min || 30,
		scheduleInterval: shop?.intervalo_agenda_min || 30,
		nomeProfissional: profissional?.nome || "",
		fotoProfissionalUrl: profissional?.foto_url || "",
		photo_url: profissional?.foto_url || "",
		negocio_id: shop?.id,
		profissional_id: profissional?.id,
	};
}

export async function get(user: any) {
	const [shop, profissional] = await Promise.all([
		findShop(user.negocio_id),
		findProfissional(user),
	]);

	return toProfile({ shop, profissional });
}

export async function upsert(payload: Record<string, any>, user: any) {
	let shop = await findShop(user.negocio_id);

	if (user.role === "admin") {
		const shopUpdates: Record<string, any> = {};

		if (payload.nomeNegocio !== undefined) shopUpdates.nome = payload.nomeNegocio;
		if (payload.phone !== undefined) shopUpdates.telefone = payload.phone || null;
		if (payload.address !== undefined) shopUpdates.endereco = payload.address || null;
		if (payload.openingTime !== undefined) {
			shopUpdates.horario_abertura = payload.openingTime || null;
		}
		if (payload.closingTime !== undefined) {
			shopUpdates.horario_fechamento = payload.closingTime || null;
		}
		if (payload.appointmentDuration !== undefined) {
			shopUpdates.duracao_atendimento_min = payload.appointmentDuration;
		}
		if (payload.scheduleInterval !== undefined) {
			shopUpdates.intervalo_agenda_min = payload.scheduleInterval;
		}
		if (payload.termos !== undefined) shopUpdates.termos = payload.termos;

		if (Object.keys(shopUpdates).length > 0) {
			const { data, error } = await supabase
				.from("negocios")
				.update(shopUpdates)
				.eq("id", user.negocio_id)
				.select()
				.maybeSingle();

			if (error && error.code !== "PGRST116") throw error;
			if (!data) {
				throw new AppError(
					404,
					"NEGOCIO_NOT_FOUND",
					"Negocio nao encontrado.",
				);
			}
			shop = data;
		}
	}

	let profissional = await findProfissional(user);
	const profissionalUpdates: Record<string, any> = {};

	if (payload.nomeProfissional !== undefined) {
		profissionalUpdates.nome = payload.nomeProfissional || "";
	}

	if (payload.removerFotoProfissional) {
		profissionalUpdates.foto_url = null;
	}

	if (payload.fotoProfissional?.dataUrl) {
		if (!user.profissional_id) {
			throw new AppError(
				400,
				"PROFISSIONAL_PROFILE_NOT_FOUND",
				"Perfil de profissional nao encontrado.",
			);
		}

		profissionalUpdates.foto_url = await AvatarStorageService.uploadProfissionalAvatar({
			negocioId: user.negocio_id,
			profissionalId: user.profissional_id,
			dataUrl: payload.fotoProfissional.dataUrl,
		});
	}

	if (Object.keys(profissionalUpdates).length > 0 && user.profissional_id) {
		const { data, error } = await supabase
			.from("profissionais")
			.update(profissionalUpdates)
			.eq("id", user.profissional_id)
			.eq("negocio_id", user.negocio_id)
			.select()
			.maybeSingle();

		if (error && error.code !== "PGRST116") throw error;
		profissional = data || profissional;
	}

	return toProfile({ shop, profissional });
}

if (typeof module !== "undefined" && module.exports) { module.exports = {
	get,
	upsert,
}; }
export default {
	get,
	upsert,
};
