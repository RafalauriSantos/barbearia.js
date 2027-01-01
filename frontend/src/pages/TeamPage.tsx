import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronLeft, ChevronRight, Settings } from "lucide-react";
import { BottomNav } from "@/components/BottomNav";
import { AdminDashboard } from "@/components/AdminDashboard";
import {
	EmptyState,
	IconButton,
	ScreenHeader,
} from "@/components/ScreenPrimitives";
import {
	formatDayKey,
	getCachedAppointmentsForDay,
	getCachedProfissionais,
	getAppointmentsForDayWithFilters,
	loadProfissionais,
} from "@/lib/store";
import { useAuth } from "@/context/AuthContext";

function normalizeText(value?: string | null): string {
	return String(value || "")
		.trim()
		.toLowerCase();
}

function isOwnerProfissional(profissional?: any, user?: any): boolean {
	if (!profissional || !user) return false;

	if (user.profissional_id && profissional.id === user.profissional_id) return true;
	if (user.id && profissional.usuario_id === user.id) return true;

	const profissionalEmail = normalizeText(profissional.email);
	const userEmail = normalizeText(user.email);
	if (profissionalEmail && userEmail && profissionalEmail === userEmail) return true;

	const nomeProfissional = normalizeText(profissional.name || profissional.nome);
	const userName = normalizeText(user.nome || user.name);
	return Boolean(nomeProfissional && userName && nomeProfissional === userName);
}

function getOwnerProfissionalIds(profissionais: any[], user?: any): Set<string> {
	const ids = new Set<string>();
	if (user?.profissional_id) ids.add(user.profissional_id);
	for (const profissional of profissionais) {
		if (isOwnerProfissional(profissional, user)) ids.add(profissional.id);
	}
	return ids;
}

function formatTeamDate(date: Date): string {
	const months = [
		"janeiro",
		"fevereiro",
		"março",
		"abril",
		"maio",
		"junho",
		"julho",
		"agosto",
		"setembro",
		"outubro",
		"novembro",
		"dezembro",
	];
	return `${date.getDate()} de ${months[date.getMonth()]}`;
}

export default function TeamPage() {
	const navigate = useNavigate();
	const { user } = useAuth();
	const isAdmin = user?.role === "admin";
	const initialDate = new Date();
	const initialDayKey = formatDayKey(initialDate);
	const initialAppointments = getCachedAppointmentsForDay(initialDayKey);
	const initialProfissionais = getCachedProfissionais();
	const [currentDate, setCurrentDate] = useState(initialDate);
	const [appointments, setAppointments] = useState(initialAppointments || []);
	const [profissionais, setProfissionais] = useState(initialProfissionais || []);
	const [isLoading, setIsLoading] = useState(
		!(initialAppointments && initialProfissionais),
	);
	const hasLoadedRef = useRef(Boolean(initialAppointments && initialProfissionais));
	const [errorMessage, setErrorMessage] = useState("");
	const [teamSheetOpen, setTeamSheetOpen] = useState(false);
	const dayKey = formatDayKey(currentDate);
	const ownerProfissionalIds = useMemo(
		() => getOwnerProfissionalIds(profissionais, user),
		[profissionais, user],
	);
	const teamProfissionais = useMemo(
		() => profissionais.filter((profissional: any) => !ownerProfissionalIds.has(profissional.id)),
		[profissionais, ownerProfissionalIds],
	);
	const teamAppointments = useMemo(
		() =>
			appointments.filter(
				(appointment: any) => !ownerProfissionalIds.has(appointment.profissional_id),
			),
		[appointments, ownerProfissionalIds],
	);

	const reload = useCallback(async () => {
		const hasLoaded = hasLoadedRef.current;
		setIsLoading(!hasLoaded);
		setErrorMessage("");
		try {
			const list = await getAppointmentsForDayWithFilters(dayKey, {}, {
				force: true,
			});
			setAppointments(list);
		} catch (error) {
			if (!hasLoaded) {
				setAppointments([]);
			}
			setErrorMessage((error as any)?.message || "Falha ao carregar dados da equipe.");
		} finally {
			setIsLoading(false);
			hasLoadedRef.current = true;
		}
	}, [dayKey]);

	const reloadProfissionais = useCallback(async () => {
		const hasLoaded = hasLoadedRef.current;
		try {
			const list = await loadProfissionais({ force: true });
			setProfissionais(list);
			return list;
		} catch (error) {
			if (!hasLoaded) {
				setProfissionais([]);
			}
			setErrorMessage((error as any)?.message || "Falha ao carregar barbeiros.");
			return [];
		}
	}, []);

	const reloadAll = useCallback(async () => {
		await Promise.all([reload(), reloadProfissionais()]);
	}, [reload, reloadProfissionais]);

	useEffect(() => {
		if (!isAdmin) return;
		reloadAll();
	}, [isAdmin, reloadAll]);

	const prevDay = () => {
		const d = new Date(currentDate);
		d.setDate(d.getDate() - 1);
		setCurrentDate(d);
	};

	const nextDay = () => {
		const d = new Date(currentDate);
		d.setDate(d.getDate() + 1);
		setCurrentDate(d);
	};

	if (!isAdmin) {
		return (
			<div className="app-shell flex flex-col overflow-hidden bg-background">
				<ScreenHeader
					eyebrow="Equipe"
					title="Acesso restrito"
					action={
						<IconButton label="Voltar" onClick={() => navigate("/app")}>
							‹
						</IconButton>
					}
				/>

				<div className="min-h-0 flex-1 overflow-y-auto px-4 pt-6 safe-bottom">
					<EmptyState title="Acesso restrito ao administrador." />
				</div>

				<BottomNav />
			</div>
		);
	}

	return (
		<div className="app-shell flex flex-col overflow-hidden bg-background">
			<header className="z-50 shrink-0 border-b border-border bg-background/95 px-4 py-6 backdrop-blur">
				<div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4">
					<h1 className="min-w-0 truncate font-logo text-lg leading-none text-foreground sm:text-xl">
						Equipe
					</h1>
					<div className="flex items-center justify-center gap-1.5 sm:gap-3">
						<IconButton label="Dia anterior" onClick={prevDay} className="h-9 w-9">
							<ChevronLeft aria-hidden="true" className="h-5 w-5" strokeWidth={2} />
						</IconButton>
						<span className="w-[88px] text-center font-client text-[13px] font-semibold text-foreground sm:w-[120px] sm:text-sm">
							{formatTeamDate(currentDate)}
						</span>
						<IconButton label="Próximo dia" onClick={nextDay} className="h-9 w-9">
							<ChevronRight aria-hidden="true" className="h-5 w-5" strokeWidth={2} />
						</IconButton>
					</div>
					<IconButton
						label="Gerenciar equipe"
						onClick={() => setTeamSheetOpen(true)}
						className="h-9 w-9 justify-self-end">
						<Settings aria-hidden="true" className="h-5 w-5" strokeWidth={2} />
					</IconButton>
				</div>
			</header>

			<AdminDashboard
				dayKey={dayKey}
				profissionais={teamProfissionais}
				appointments={teamAppointments}
				isLoading={isLoading}
				errorMessage={errorMessage}
				onRetry={reloadAll}
				onReload={reloadAll}
				teamSheetOpen={teamSheetOpen}
				onTeamSheetOpenChange={setTeamSheetOpen}
			/>

			<BottomNav />
		</div>
	);
}
