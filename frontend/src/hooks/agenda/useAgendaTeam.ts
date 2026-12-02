import { useEffect, useMemo, useState } from "react";
import { loadBarbers, loadProfile } from "@/lib/store";
import { getAvatarColor, isOwnBarber } from "@/lib/agenda/barbeiros";

export function useAgendaTeam({ user, isAdmin, initialCache, setErrorMessage }: any) {
	const [barbers, setBarbers] = useState<any[]>(initialCache.barbers || []);
	const [profile, setProfile] = useState<any>(initialCache.profile || null);
	const [activeBarberId, setActiveBarberId] = useState("");

	const barberOptions = useMemo(() => {
		if (!isAdmin) return [];
		return barbers
			.filter((barber) => !isOwnBarber(barber, user))
			.map((barber, index) => ({
				...barber,
				photo_url: barber.photo_url || barber.foto_url || null,
				color: getAvatarColor(index),
			}));
	}, [barbers, isAdmin, user]);
	const activeExternalBarber = useMemo(
		() => barberOptions.find((barber) => barber.id === activeBarberId) || null,
		[activeBarberId, barberOptions],
	);
	const ownAgendaName = profile?.barberName || user?.nome || "Minha agenda";
	const ownAgendaPhotoUrl = profile?.barberPhotoUrl || profile?.photo_url || "";
	const activeAgendaName =
		activeExternalBarber ?
			activeExternalBarber.name || activeExternalBarber.nome
		:	ownAgendaName;
	const activeAgendaPhotoUrl =
		activeExternalBarber ?
			activeExternalBarber.photo_url || activeExternalBarber.foto_url
		:	ownAgendaPhotoUrl;
	const agendaSubtitle =
		activeExternalBarber ?
			`agenda de ${activeExternalBarber.name || activeExternalBarber.nome}`
		:	"sua agenda";
	const shopName = profile?.shopName || "Marque's";

	useEffect(() => {
		loadProfile({ force: false })
			.then((data) => setProfile(data || {}))
			.catch(() => {
				if (!initialCache.profile) setProfile({});
			});
	}, [initialCache.profile]);

	useEffect(() => {
		if (!isAdmin) return;
		loadBarbers({ force: false })
			.then((list) => {
				setBarbers(list);
				setActiveBarberId((current) => {
					const availableIds = new Set(
						list
							.filter((barber: any) => !isOwnBarber(barber, user))
							.map((barber: any) => barber.id),
					);
					if (current && availableIds.has(current)) return current;
					return "";
				});
			})
			.catch((error: any) => {
				if (!initialCache.barbers) setBarbers([]);
				setErrorMessage(error?.message || "Falha ao carregar barbeiros.");
			});
	}, [initialCache.barbers, isAdmin, user]);

	return {
		barbers,
		activeBarberId,
		setActiveBarberId,
		barberOptions,
		activeExternalBarber,
		activeAgendaName,
		activeAgendaPhotoUrl,
		agendaSubtitle,
		shopName,
	};
}
