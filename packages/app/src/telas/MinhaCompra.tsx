import {
	CaretRight,
	Check,
	CheckCircle,
	House,
	Info,
	SpinnerGap,
	User,
	WhatsappLogo,
} from '@phosphor-icons/react'
import type { ReactNode } from 'react'
import type { MeuFinanciamento, MeuInteresse, MinhaNegociacao } from '../api/tipos'
import { diaEMes, type EtapaDaLinha } from '../lib/compra'
import type { ContatoDoCorretor } from '../lib/corretor'
import { formatarReais } from '../lib/dinheiro'
import { INTERESSE_ENVIADO } from '../lib/interesse'
import { BarraDeBaixo } from '../ui/BarraDeBaixo'
import { Botao } from '../ui/Botao'
import { Carregando } from '../ui/Carregando'
import { Foto } from '../ui/Foto'

type Comum = { aoIr: (caminho: string) => void }
export type Predio = { nome: string; bairro: string; foto: string | null }

/**
 * O esqueleto da aba nas três situações (19, 19.1 e 20, redesenhadas na task 117): o topo `green-soft` com o título e o
 * corretor de pasta na mão (a identidade da 109), o conteúdo e a barra de baixo. O topo rola junto com o conteúdo, para
 * a linha do tempo da 20 ter a tela inteira; só a faixa do entalhe (`topo-seguro`) fica, na cor do topo.
 */
function TelaDaCompra({ aoIr, children }: Comum & { children: ReactNode }) {
	return (
		<main className="flex h-full flex-col bg-bg-warm">
			<div className="topo-seguro shrink-0 bg-green-soft" />
			<div data-rola className="flex min-h-0 flex-1 flex-col overflow-y-auto">
				<header className="shrink-0 rounded-b-topo bg-green-soft">
					<div className="relative h-32 overflow-hidden">
						{/* a margem do mascote: a 390 cabe numa linha, como no pen; mais estreito, quebra e não passa por baixo dele */}
						<h1 className="relative z-10 mr-36 break-words pt-4 pl-6 font-extrabold text-boas-vindas text-ink">
							Minha compra
						</h1>
						<img
							src="/mascote/corretor-pasta.png"
							alt=""
							className="absolute right-2.5 bottom-0 h-32 w-36 object-contain object-bottom"
						/>
					</div>
				</header>
				{children}
			</div>
			<BarraDeBaixo ativa="compra" aoIr={aoIr} />
		</main>
	)
}

/** O cartão que sobe 34 sobre o topo, como a busca do Explorar (`m4I76`): o do imóvel na 20 e o do interesse na 19.1. */
const CARTAO_SOBRE_O_TOPO = 'flex flex-col gap-3 rounded-cartao bg-surface p-4 shadow-busca'

/** 19 · Minha compra — vazia (`UVzIJ`). */
export function MinhaCompraVazia({ aoIr, carregando = false }: Comum & { carregando?: boolean }) {
	return (
		<TelaDaCompra aoIr={aoIr}>
			<div className="flex flex-1 flex-col justify-center gap-4 px-8">
				{carregando ? (
					<Carregando texto="Carregando sua compra…" />
				) : (
					<>
						<span className="flex size-22 items-center justify-center rounded-full bg-green-soft">
							<House size={40} aria-hidden="true" className="text-green-dark" />
						</span>
						<h2 className="font-bold text-ink text-titulo-menor">
							Sua jornada começa quando você encontrar um apartamento
						</h2>
						<p className="text-apoio text-ink-soft">
							Quando você tocar em “Tenho interesse”, a gente passa a acompanhar cada etapa por aqui.
						</p>
						<Botao onClick={() => aoIr('/explorar')}>Ver apartamentos</Botao>
					</>
				)}
			</div>
		</TelaDaCompra>
	)
}

/** O prédio: a foto 64 e o nome e o bairro (19.1 e 20). */
function LinhaDoPredio({ predio }: { predio: Predio | null }) {
	return (
		<div className="flex items-center gap-3.5">
			<Foto src={predio?.foto ?? undefined} className="size-16 shrink-0 rounded-xl" carregar="eager" />
			<div className="flex min-w-0 flex-1 flex-col gap-px">
				<h2 className="font-bold text-ink text-secao leading-corrido">{predio?.nome ?? 'Seu imóvel'}</h2>
				{predio?.bairro && <p className="text-corpo text-ink-soft">{predio.bairro}</p>}
			</div>
		</div>
	)
}

const Divisor = () => <hr className="h-px border-0 bg-divider" />

/** 19.1 · Minha compra — interesse enviado (`t31Int`): sem negociação (task 31, decisão 7). */
export function MinhaCompraInteresse({
	aoIr,
	interesse,
	foto,
}: Comum & { interesse: MeuInteresse; foto: string | null }) {
	return (
		<TelaDaCompra aoIr={aoIr}>
			<div className="relative -mt-8.5 px-6 pb-4">
				<section className={CARTAO_SOBRE_O_TOPO}>
					<LinhaDoPredio predio={{ nome: interesse.empreendimentoNome, bairro: interesse.bairro, foto }} />
					<Divisor />
					<p className="flex items-center gap-2.5 font-bold text-campo text-ink">
						<span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-green">
							<Check weight="bold" size={18} aria-hidden="true" className="text-surface" />
						</span>
						Interesse enviado em {diaEMes(interesse.enviadoEm)}
					</p>
					<p className="text-corpo text-ink-soft">{INTERESSE_ENVIADO}</p>
				</section>
			</div>
		</TelaDaCompra>
	)
}

type PropsDaNegociacao = Comum & {
	negociacao: MinhaNegociacao
	empreendimento: Predio | null
	financiamento: MeuFinanciamento | null
	etapas: EtapaDaLinha[]
	/** O cartão do corretor, ou da DW quando ele não tem WhatsApp (`contatoDoCorretor`, I5). */
	contato: ContatoDoCorretor
	/** "Documentos" abre a 20.1. */
	aoAbrirDocumentos: () => void
}

/**
 * A cor de cada situação da linha do tempo (task 117): o feito em verde, o atual em navy com o halo `navy-soft`, o
 * futuro só com o contorno. O trilho abaixo de uma etapa fica verde quando ela já foi feita.
 */
const COR: Record<EtapaDaLinha['estado'], { ponto: string; detalhe: string; trilho: string }> = {
	feito: { ponto: 'bg-green', detalhe: 'text-green-dark', trilho: 'bg-green' },
	atual: { ponto: 'bg-navy outline-4 outline-navy-soft', detalhe: 'text-navy', trilho: 'bg-divider' },
	futuro: { ponto: 'border-2 border-divider bg-surface', detalhe: 'text-ink-mute', trilho: 'bg-divider' },
}

function Ponto({ estado }: { estado: EtapaDaLinha['estado'] }) {
	const Icone = estado === 'feito' ? Check : estado === 'atual' ? SpinnerGap : null
	return (
		<span className={`flex size-7 shrink-0 items-center justify-center rounded-full ${COR[estado].ponto}`}>
			{Icone && <Icone weight="bold" size={16} aria-hidden="true" className="text-surface" />}
		</span>
	)
}

/**
 * `C2 · Corretor` (`ffgdr`, cartão desde a task 117): o primeiro nome e o botão de WhatsApp; sem WhatsApp, a DW
 * (`w11ER`).
 */
export function CartaoDoCorretor({ contato }: { contato: PropsDaNegociacao['contato'] }) {
	return (
		<a
			href={contato.link}
			target="_blank"
			rel="noreferrer"
			aria-label={contato.rotulo}
			className="flex items-center gap-3.5 rounded-cartao bg-surface px-4 py-3.5 shadow-cartao"
		>
			<span className="flex size-14.5 shrink-0 items-center justify-center rounded-full bg-green-soft">
				<User size={24} aria-hidden="true" className="text-green-dark" />
			</span>
			<span className="flex min-w-0 flex-1 flex-col gap-0.5">
				<span className="font-bold text-ink text-nome-da-pessoa">{contato.nome}</span>
				<span className="text-ink-soft text-nota leading-aviso">{contato.papel}</span>
			</span>
			<span className="flex size-12.5 shrink-0 items-center justify-center rounded-full bg-green">
				<WhatsappLogo weight="fill" size={28} aria-hidden="true" className="text-surface" />
			</span>
		</a>
	)
}

/**
 * 20 · Minha compra — negociação ativa (`bN0jI`): o cartão do imóvel com os números, o do corretor e o da linha do
 * tempo, com as etapas coloridas.
 */
export function MinhaCompraNegociacao(p: PropsDaNegociacao) {
	const numeros: [string, string | null][] = p.financiamento
		? [
				['Valor do imóvel', p.financiamento.valorUnidade],
				['Entrada', p.financiamento.entrada],
				['Parcela estimada', p.financiamento.parcelaEstimada],
			]
		: []
	const temNumeros = numeros.some(([, valor]) => valor)
	return (
		<TelaDaCompra aoIr={p.aoIr}>
			<div className="relative -mt-8.5 flex flex-col gap-3 px-6 pb-4">
				<section className={CARTAO_SOBRE_O_TOPO}>
					{/* no telefone estreito, a data quebra e a pílula fica numa linha */}
					<div className="flex items-center justify-between gap-2">
						<span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-green-soft px-3 py-1.5 font-bold text-aba text-green-dark">
							<CheckCircle size={20} aria-hidden="true" />
							Imóvel ativo
						</span>
						{p.negociacao.atualizadoEm && (
							<span className="text-right font-semibold text-aba text-ink-soft leading-corrido">
								Atualizado em {diaEMes(p.negociacao.atualizadoEm)}
							</span>
						)}
					</div>
					<LinhaDoPredio predio={p.empreendimento} />
					{temNumeros && (
						<>
							<Divisor />
							<dl className="flex gap-2.5">
								{numeros.map(([rotulo, valor]) =>
									valor ? (
										<div key={rotulo} className="flex min-w-0 flex-1 flex-col gap-0.5 whitespace-nowrap">
											<dt className="font-semibold text-aba text-ink-mute leading-corrido">{rotulo}</dt>
											<dd className="font-bold text-corpo text-ink">{formatarReais(valor)}</dd>
										</div>
									) : null,
								)}
							</dl>
						</>
					)}
				</section>
				<CartaoDoCorretor contato={p.contato} />
				<p className="flex gap-2.25 text-ink-mute text-nota">
					<Info size={20} aria-hidden="true" className="shrink-0" />
					{p.contato.pelaDw
						? 'Para trocar de imóvel, fale com a DW.'
						: 'Para trocar de imóvel, fale com seu corretor.'}
				</p>
				<section className="flex flex-col gap-3 rounded-cartao bg-surface px-4.5 py-4 shadow-cartao">
					<h2 className="font-bold text-campo text-ink">Como está sua compra</h2>
					<ol className="flex flex-col">
						{p.etapas.map((e, i) => {
							const ultima = i === p.etapas.length - 1
							const textos = (
								<span className={`flex flex-1 flex-col gap-0.5 pt-0.75 ${ultima ? '' : 'pb-3.5'}`}>
									<span
										className={`text-apoio ${e.estado === 'futuro' ? 'font-medium text-ink-mute' : 'font-bold text-ink'}`}
									>
										{e.titulo}
									</span>
									{e.detalhe && (
										<span className={`font-semibold text-nota ${COR[e.estado].detalhe}`}>{e.detalhe}</span>
									)}
								</span>
							)
							return (
								<li key={e.titulo} className="flex gap-3.5">
									<span className="flex w-7 shrink-0 flex-col items-center">
										<Ponto estado={e.estado} />
										{!ultima && (
											<span aria-hidden="true" className={`w-0.5 flex-1 ${COR[e.estado].trilho}`} />
										)}
									</span>
									{e.titulo === 'Documentos' ? (
										<button type="button" onClick={p.aoAbrirDocumentos} className="flex flex-1 text-left">
											{textos}
											<CaretRight
												weight="bold"
												size={22}
												aria-hidden="true"
												className="shrink-0 text-ink-mute"
											/>
										</button>
									) : (
										textos
									)}
								</li>
							)
						})}
					</ol>
				</section>
			</div>
		</TelaDaCompra>
	)
}
