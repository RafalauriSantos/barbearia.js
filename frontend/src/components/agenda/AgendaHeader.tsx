import { IconButton } from "@/components/ScreenPrimitives";
import { formatCurrency, formatDateDisplay } from "@/lib/store";
import { getAvatarColor, getInitials } from "@/lib/agenda/profissionais";
import { useNavigate } from "react-router-dom";

export function AgendaHeader({
	activeAgendaName,
	activeAgendaPhotoUrl,
	agendaSubtitle,
	nomeNegocio,
	profissionalOptions,
	activeProfissionalId,
	activeExternalProfissional,
	onSelectProfissional,
	summary,
	currentDate,
	todaySelected,
	onPrevDay,
	onNextDay,
}: any) {
	const navigate = useNavigate();
	return (
		<header className="agenda-header">
			<div className="flex items-center justify-between">
				<div className="profile">
					<div className="avatar-agenda overflow-hidden">
						{activeAgendaPhotoUrl ?
							<img
								src={activeAgendaPhotoUrl}
								alt={activeAgendaName}
								className="h-full w-full object-cover rounded-full"
							/>
						:	<span>{getInitials(activeAgendaName)}</span>}
					</div>
					<div>
						<div className="profile-name">{activeAgendaName}</div>
						<p className="sr-only">{agendaSubtitle}</p>
						<div className="profile-shop">{nomeNegocio}</div>
					</div>
				</div>
				<IconButton
					label="Configurações"
					onClick={() => navigate("/settings")}
					className="h-8 w-8 text-[var(--gray)] hover:text-[var(--white)]">
					⚙
				</IconButton>
			</div>

			{profissionalOptions.length > 0 && (
				<div className="mt-3">
					<div className="flex gap-3 overflow-x-auto pb-1 no-scrollbar">
						{profissionalOptions.map((profissional: any, index: number) => {
							const isActive = activeProfissionalId === profissional.id;
							return (
								<button
									key={profissional.id}
									type="button"
									onClick={() => onSelectProfissional(profissional.id)}
									className="flex shrink-0 flex-col items-center gap-1">
									<div
										className={`flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border-2 ${
											isActive ? "border-[var(--green)]" : "border-transparent"
										}`}
										style={{
											background: profissional.color || getAvatarColor(index),
										}}>
										{profissional.photo_url ?
											<img
												src={profissional.photo_url}
												alt={profissional.name}
												className="h-full w-full object-cover"
											/>
										:	<span className="text-[10px] font-semibold text-white">
												{getInitials(profissional.name || profissional.nome)}
											</span>
										}
									</div>
									<span
										className={`max-w-[52px] truncate text-[8px] ${
											isActive ? "text-[var(--green)]" : "text-[var(--gray)]"
										}`}>
										{profissional.name || profissional.nome}
									</span>
								</button>
							);
						})}
						{activeExternalProfissional && (
							<button
								type="button"
								onClick={() => onSelectProfissional("")}
								className="mt-0.5 flex h-9 shrink-0 items-center rounded-full border border-[#14532d]/80 bg-[#052e1b] px-3 font-mono-ui text-[10px] lowercase text-[var(--green)] transition-colors">
								← minha agenda
							</button>
						)}
					</div>
				</div>
			)}

			<div className="stats-card-compact stats-agenda">
				<div className="stat-agenda green">
					Recebido <b>{'​'}{formatCurrency(summary.totalReceived)}</b>
				</div>
				<div className="stat-divider" />
				<div className="stat-agenda amber">
					A cobrar <b>{'​'}{formatCurrency(summary.toCollect)}</b>
				</div>
			</div>

			<div className="date-row">
				<button
					type="button"
					onClick={onPrevDay}
					aria-label="Dia anterior"
					className="arrow-btn">
					‹
				</button>
				<div className="date-pill">
					{formatDateDisplay(currentDate)}
					{todaySelected && <span className="today-tag">hoje</span>}
				</div>
				<button
					type="button"
					onClick={onNextDay}
					aria-label="Próximo dia"
					className="arrow-btn">
					›
				</button>
			</div>
		</header>
	);
}
