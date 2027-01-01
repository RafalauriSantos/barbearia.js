import { Link, Navigate } from "react-router-dom";
import { BrandName } from "@/components/BrandName";
import { getAccessToken } from "@/lib/auth";

const focusClass =
	"focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary";

const metrics = [
	["1", "Agenda diária"],
	["3", "Status de caixa"],
	["24h", "Controle online"],
];

const journey = [
	{
		step: "Abrir o dia",
		text: "Veja horários, profissionais e pendências antes do primeiro cliente sentar.",
	},
	{
		step: "Atender",
		text: "Atualize status de pagamento, fiado e observações sem sair da agenda.",
	},
	{
		step: "Fechar caixa",
		text: "Receitas, produtos e despesas ficam prontos para conferir no fim do expediente.",
	},
];

const timeline = [
	["09:00", "Serviço premium", "Pago"],
	["10:30", "Serviço completo", "Aberto"],
	["14:00", "Serviço combinado", "Fiado"],
];

const highlights = [
	["Agenda", "Dia organizado por horário, profissional e status."],
	["Caixa", "Entradas, produtos e despesas no mesmo fluxo."],
	["Equipe", "Acesso separado para dono e profissionais."],
];

interface PrimaryLinkProps {
	to: string;
	children: React.ReactNode;
	className?: string;
}

function PrimaryLink({ to, children, className = "" }: PrimaryLinkProps) {
	return (
		<Link
			to={to}
			className={`inline-flex min-h-12 items-center justify-center rounded-md px-6 py-3 text-center font-mono-ui text-sm transition-[background-color,border-color,color,box-shadow,transform] active:scale-[0.99] ${focusClass} ${className}`}>
			{children}
		</Link>
	);
}

export default function LandingPage() {
	if (typeof window !== "undefined" && getAccessToken()) {
		let lastPath = "/app";
		try {
			lastPath = localStorage.getItem("gestor_barbearia_last_path") || "/app";
		} catch {
			// Armazenamento bloqueado: volta para /app.
		}
		return <Navigate to={lastPath} replace />;
	}

	return (
		<main className="h-[var(--app-height)] overflow-y-auto overflow-x-hidden bg-background-deep text-white">
			<section className="relative min-h-[88svh] overflow-hidden">
				<picture className="absolute inset-0 block h-full w-full">
					<source
						srcSet="/images/landing-hero-profissionaishop.webp"
						type="image/webp"
					/>
					<img
						src="/images/landing-hero-profissionaishop.png"
						alt="Balcão de atendimento com tablet exibindo agenda e indicadores financeiros"
						width="1400"
						height="788"
						{...({ fetchpriority: "high" } as any)}
						className="h-full w-full object-cover object-[61%_center] sm:object-center"
					/>
				</picture>
				<div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(3,8,7,0.98)_0%,rgba(3,8,7,0.88)_38%,rgba(3,8,7,0.48)_68%,rgba(3,8,7,0.18)_100%)]" />
				<div className="absolute inset-0 bg-[radial-gradient(circle_at_75%_36%,rgba(246,190,116,0.16),transparent_32%),linear-gradient(180deg,rgba(6,13,11,0)_68%,rgba(6,13,11,0.94)_100%)]" />

				<div className="absolute inset-x-0 top-0 z-20">
					<nav
						aria-label="Navegação principal"
						className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 pb-4 pt-[calc(1.25rem+env(safe-area-inset-top))] sm:px-7">
						<Link
							to="/"
							className={`flex min-w-0 items-center gap-3 rounded-md ${focusClass}`}>
							<span
								aria-hidden="true"
								className="relative flex h-10 w-10 items-center justify-center rounded-md border border-primary/35 bg-primary/10">
								<span className="absolute h-[3px] w-5 rotate-[-34deg] rounded-full bg-primary" />
								<span className="absolute mt-1 h-[3px] w-4 rounded-full bg-status-fiado" />
							</span>
							<span className="min-w-0">
								<BrandName size="sm" className="block text-white" />
								<span className="block truncate font-client text-xs text-primary/75">
									Operação em tempo real
								</span>
							</span>
						</Link>
						<Link
							to="/login"
							className={`hidden rounded-md border border-white/[0.16] bg-white/[0.08] px-4 py-2 font-client text-xs text-white/82 backdrop-blur transition-[background-color,border-color,color] hover:border-status-fiado/45 hover:bg-white/[0.12] hover:text-white sm:inline-flex ${focusClass}`}>
							Entrar
						</Link>
					</nav>
				</div>

				<div className="relative z-10 mx-auto flex min-h-[88svh] w-full max-w-6xl items-center px-5 pb-16 pt-28 sm:px-7 lg:pt-32">
					<div className="max-w-[690px]">
						<p className="font-client text-xs font-semibold text-primary tracking-wide">
							Agenda, caixa e equipe no mesmo ritmo
						</p>
						<h1 className="mt-4 max-w-[760px] text-white">
							<BrandName size="hero" />
						</h1>
						<p className="mt-5 max-w-[34rem] text-pretty font-client text-base leading-relaxed text-white/[0.78] sm:text-lg">
							Um painel operacional para abrir o dia, atender, receber e
							fechar o caixa sem depender de caderno, WhatsApp e planilha.
						</p>

						<div className="mt-8 flex flex-col gap-3 sm:flex-row">
							<PrimaryLink
								to="/login?mode=signup"
								className="bg-primary text-primary-foreground shadow-lg shadow-primary/20 hover:bg-primary/90">
								Criar acesso
							</PrimaryLink>
							<PrimaryLink
								to="/login"
								className="border border-white/[0.18] bg-white/[0.08] text-white/[0.9] backdrop-blur hover:border-white/[0.36] hover:bg-white/[0.12] hover:text-white">
								Entrar na conta
							</PrimaryLink>
						</div>

						<div className="mt-9 grid w-full max-w-xl grid-cols-3 gap-2 border-y border-white/[0.12] py-4">
							{metrics.map(([value, label]) => (
								<div key={label} className="min-w-0">
									<p className="font-value text-2xl text-white">{value}</p>
									<p className="mt-1 break-words font-client text-[10px] text-white/[0.54]">
										{label}
									</p>
								</div>
							))}
						</div>
					</div>
				</div>
			</section>

			<section className="border-t border-white/10 bg-background-deep px-5 py-12 sm:px-7 lg:py-16">
				<div className="mx-auto grid w-full max-w-6xl gap-9 lg:grid-cols-[0.8fr_1.2fr] lg:items-start">
					<div>
						<p className="font-client text-xs font-semibold text-primary tracking-wide">
							Feito para o balcão
						</p>
						<h2 className="mt-3 max-w-md text-balance font-logo text-3xl leading-none text-white sm:text-5xl">
							A rotina do negócio em três momentos.
						</h2>
						<p className="mt-4 max-w-md text-pretty font-client text-sm leading-relaxed text-white/62">
							O produto não tenta virar um ERP. Ele organiza o que acontece no
							dia: cliente chegando, horário mudando, pagamento entrando e
							despesa aparecendo.
						</p>
					</div>

					<div className="grid gap-0 border-y border-white/10 lg:grid-cols-3 lg:border-y-0">
						{journey.map((item, index) => (
							<div
								key={item.step}
								className="border-b border-white/10 py-5 last:border-b-0 lg:border-b-0 lg:border-l lg:px-6 lg:first:border-l-0">
								<h3 className="mt-4 font-logo text-2xl leading-tight text-white">
									{item.step}
								</h3>
								<p className="mt-3 text-pretty font-client text-sm leading-relaxed text-white/[0.58]">
									{item.text}
								</p>
							</div>
						))}
					</div>
				</div>
			</section>

			<section className="bg-background px-5 py-12 sm:px-7 lg:py-16">
				<div className="mx-auto grid w-full max-w-6xl gap-8 lg:grid-cols-[1.04fr_0.96fr] lg:items-center">
					<div className="rounded-md border border-white/10 bg-card p-4 shadow-2xl shadow-black/25">
						<div className="flex items-center justify-between border-b border-white/10 pb-4">
							<div className="min-w-0">
								<p className="font-client text-xs text-white/50">
									Hoje
								</p>
								<p className="mt-1 truncate font-logo text-2xl text-white">
									Agenda viva
								</p>
							</div>
							<p className="font-value text-3xl text-primary">R$ 420</p>
						</div>

						<div className="mt-4 space-y-2">
							{timeline.map(([time, service, status]) => (
								<div
									key={time}
									className="grid min-h-[54px] grid-cols-[64px_1fr_auto] items-center gap-3 rounded-md border border-white/[0.07] bg-black/[0.16] px-3 py-3">
									<span className="font-mono-ui text-xs text-white">
										{time}
									</span>
									<span className="min-w-0 truncate font-client text-sm text-white/[0.68]">
										{service}
									</span>
									<span
										className={`rounded-md border px-2 py-1 font-mono-ui text-[9px] ${
											status === "Pago" ?
												"border-primary/25 bg-primary/10 text-primary"
											: status === "Fiado" ?
												"border-status-fiado/25 bg-status-fiado/10 text-status-fiado"
											:	"border-white/[0.12] text-white/[0.6]"
										}`}>
										{status}
									</span>
								</div>
							))}
						</div>
					</div>

					<div>
						<p className="font-client text-xs font-semibold text-primary tracking-wide">
							Simples que funciona
						</p>
						<h2 className="mt-3 text-balance font-logo text-3xl leading-none text-white sm:text-5xl">
							Do primeiro atendimento ao fechamento do caixa.
						</h2>
						<p className="mt-4 text-pretty font-client text-sm leading-relaxed text-white/[0.64]">
							Cadastre serviços, acompanhe produtos, lance despesas e veja o
							resumo financeiro sem interromper o atendimento.
						</p>

						<div className="mt-6 grid gap-3 sm:grid-cols-3 lg:grid-cols-1">
							{highlights.map(([title, text]) => (
								<div
									key={title}
									className="border-l border-white/[0.12] pl-4">
									<p className="font-client text-xs font-bold text-status-fiado">
										{title}
									</p>
									<p className="mt-1 font-client text-sm leading-relaxed text-white/[0.62]">
										{text}
									</p>
								</div>
							))}
						</div>

						<PrimaryLink
							to="/login?mode=signup"
							className="mt-7 bg-white text-background-deep hover:bg-status-fiado">
							Começar agora
						</PrimaryLink>
					</div>
				</div>
			</section>
		</main>
	);
}
