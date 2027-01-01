import { useEffect, useMemo, useState } from "react";
import { loadProfissionais, loadProfile } from "@/lib/store";
import { getAvatarColor, isOwnProfissional } from "@/lib/agenda/profissionais";

export function useAgendaTeam({ user, isAdmin, initialCache, setErrorMessage }: any) {
	const [profissionais, setProfissionais] = useState<any[]>(initialCache.profissionais || []);
	const [profile, setProfile] = useState<any>(initialCache.profile || null);
	const [activeProfissionalId, setActiveProfissionalId] = useState("");

	const profissionalOptions = useMemo(() => {
		if (!isAdmin) return [];
		return profissionais
			.filter((profissional) => !isOwnProfissional(profissional, user))
			.map((profissional, index) => ({
				...profissional,
				photo_url: profissional.photo_url || profissional.foto_url || null,
				color: getAvatarColor(index),
			}));
	}, [profissionais, isAdmin, user]);
	const activeExternalProfissional = useMemo(
		() => profissionalOptions.find((profissional) => profissional.id === activeProfissionalId) || null,
		[activeProfissionalId, profissionalOptions],
	);
	const ownAgendaName = profile?.nomeProfissional || user?.nome || "Minha agenda";
	const ownAgendaPhotoUrl = profile?.fotoProfissionalUrl || profile?.photo_url || "";
	const activeAgendaName =
		activeExternalProfissional ?
			activeExternalProfissional.name || activeExternalProfissional.nome
		:	ownAgendaName;
	const activeAgendaPhotoUrl =
		activeExternalProfissional ?
			activeExternalProfissional.photo_url || activeExternalProfissional.foto_url
		:	ownAgendaPhotoUrl;
	const agendaSubtitle =
		activeExternalProfissional ?
			`agenda de ${activeExternalProfissional.name || activeExternalProfissional.nome}`
		:	"sua agenda";
	const nomeNegocio = profile?.nomeNegocio || "Marque's";

	useEffect(() => {
		loadProfile({ force: false })
			.then((data) => setProfile(data || {}))
			.catch(() => {
				if (!initialCache.profile) setProfile({});
			});
	}, [initialCache.profile]);

	useEffect(() => {
		if (!isAdmin) return;
		loadProfissionais({ force: false })
			.then((list) => {
				setProfissionais(list);
				setActiveProfissionalId((current) => {
					const availableIds = new Set(
						list
							.filter((profissional: any) => !isOwnProfissional(profissional, user))
							.map((profissional: any) => profissional.id),
					);
					if (current && availableIds.has(current)) return current;
					return "";
				});
			})
			.catch((error: any) => {
				if (!initialCache.profissionais) setProfissionais([]);
				setErrorMessage(error?.message || "Falha ao carregar barbeiros.");
			});
	}, [initialCache.profissionais, isAdmin, user]);

	return {
		profissionais,
		activeProfissionalId,
		setActiveProfissionalId,
		profissionalOptions,
		activeExternalProfissional,
		activeAgendaName,
		activeAgendaPhotoUrl,
		agendaSubtitle,
		nomeNegocio,
	};
}
