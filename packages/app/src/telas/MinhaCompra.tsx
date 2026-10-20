import { Check, ChevronRight, CircleCheck, House, Info, Loader, MessageCircle, UserRound } from 'lucide-react'
import type { MeuFinanciamento, MeuInteresse, MinhaNegociacao } from '../api/tipos'
import { diaEMes, type EtapaDaLinha } from '../lib/compra'
import type { ContatoDoCorretor } from '../lib/corretor'
import { formatarReais } from '../lib/dinheiro'
import { INTERESSE_ENVIADO } from '../lib/interesse'
import { Botao } from '../ui/Botao'
import { Foto } from '../ui/Foto'
import { TelaDeAba } from '../ui/TelaDeAba'

type Comum = { aoIr: (caminho: string) => void }
export type Predio = { nome: string; bairro: string; foto: string | null }

/** 19 · Minha compra — vazia (`UVzIJ`). */
export function MinhaCompraVazia({ aoIr, carregando = false }: Comum & { carregando?: boolean }) {
	return (
		<TelaDeAba titulo="Minha compra" aba="compra" aoIr={aoIr}>
			<div className="flex flex-1 flex-col justify-center gap-4 px-8">
				{carregando ? (
					<p aria-busy="true" className="text-apoio text-ink-mute">
						Carregando sua compra…
					</p>
				) : (
					<>
						<span className="flex size-24 items-center justify-center rounded-full bg-surface-warm">
							<House size={20} aria-hidden="true" className="text-ink" />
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
		</TelaDeAba>
	)
}

/** O prédio: a foto 64 e o nome e o bairro (19.1 e 20). */
function LinhaDoPredio({ predio }: { predio: Predio | null }) {
	return (
		<div className="flex items-center gap-3.5">
			<Foto src={predio?.foto ?? undefined} className="size-16 shrink-0 rounded-xl" carregar="eager" />
			<div className="flex min-w-0 flex-1 flex-col gap-px">
				<h2 className="font-bold text-ink text-secao leading-corrido">{predio?.nome ?? 'Seu imóvel'}</h2>
				{predio && <p className="text-corpo text-ink-soft">{predio.bairro}</p>}
			</div>
		</div>
	)
}

/** 19.1 · Minha compra — interesse enviado (`t31Int`): sem negociação (task 31, decisão 7). */
export function MinhaCompraInteresse({
	aoIr,
	interesse,
	foto,
}: Comum & { interesse: MeuInteresse; foto: string | null }) {
	return (
		<TelaDeAba titulo="Minha compra" aba="compra" aoIr={aoIr}>
			<div className="flex flex-col gap-4 px-6 pt-1">
				<section className="rounded-2xl bg-surface p-3.5">
					<LinhaDoPredio predio={{ nome: interesse.empreendimentoNome, bairro: interesse.bairro, foto }} />
				</section>
				<p className="flex items-center gap-2.5 font-bold text-ink text-secao">
					<span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-green">
						<Check size={18} aria-hidden="true" className="text-surface" />
					</span>
					Interesse enviado em {diaEMes(interesse.enviadoEm)}
				</p>
				<p className="text-apoio text-ink-soft">{INTERESSE_ENVIADO}</p>
			</div>
		</TelaDeAba>
	)
}

type PropsDaNegociacao = Comum & {
	negociacao: MinhaNegociacao
	empreendimento: Predio | null
	financiamento: MeuFinanciamento | null
	etapas: EtapaDaLinha[]
	/** O cartão do corretor, ou da DW quando ele não tem WhatsApp (`contatoDoCorretor`, I5). */
	contato: ContatoDoCorretor
	/** Opcional só na PR D (a rota dos documentos nasce na PR E); sem ele, "Documentos" é uma etapa como as outras. */
	aoAbrirDocumentos?: () => void
}

const PONTO: Record<EtapaDaLinha['estado'], string> = {
	feito: 'bg-green',
	atual: 'bg-ink',
	futuro: 'border-2 border-divider bg-bg-warm',
}

function Ponto({ estado }: { estado: EtapaDaLinha['estado'] }) {
	const Icone = estado === 'feito' ? Check : estado === 'atual' ? Loader : null
	return (
		<span className={`flex size-6 shrink-0 items-center justify-center rounded-full ${PONTO[estado]}`}>
			{Icone && <Icone size={16} aria-hidden="true" className="text-surface" />}
		</span>
	)
}

/** `C2 · Corretor` (`ffgdr`): o primeiro nome e o botão de WhatsApp; sem WhatsApp, a DW (`w11ER`). */
export function CartaoDoCorretor({ contato }: { contato: PropsDaNegociacao['contato'] }) {
	return (
		<a
			href={contato.link}
			target="_blank"
			rel="noreferrer"
			aria-label={contato.rotulo}
			className="flex items-center gap-3.5"
		>
			<span className="flex size-14.5 shrink-0 items-center justify-center rounded-full bg-ph-warm">
				<UserRound size={20} aria-hidden="true" className="text-ink-mute" />
			</span>
			<span className="flex min-w-0 flex-1 flex-col gap-0.5">
				<span className="font-bold text-ink text-nome-da-pessoa">{contato.nome}</span>
				<span className="text-nota text-ink-soft">{contato.papel}</span>
			</span>
			<span className="flex size-12.5 shrink-0 items-center justify-center rounded-full bg-green">
				<MessageCircle size={20} aria-hidden="true" className="text-surface" />
			</span>
		</a>
	)
}

/** 20 · Minha compra — negociação ativa (`bN0jI`): o corretor, os números e a linha do tempo. */
export function MinhaCompraNegociacao(p: PropsDaNegociacao) {
	const numeros: [string, string | null][] = p.financiamento
		? [
				['Valor do imóvel', p.financiamento.valorUnidade],
				['Entrada', p.financiamento.entrada],
				['Parcela estimada', p.financiamento.parcelaEstimada],
			]
		: []
	return (
		<TelaDeAba titulo="Minha compra" aba="compra" aoIr={p.aoIr}>
			<div className="flex flex-col gap-3 px-6 pt-1">
				<div className="flex items-center justify-between">
					<span className="flex items-center gap-1.5 rounded-full bg-green-soft px-3 py-1.5 font-bold text-aba text-green-dark">
						<CircleCheck size={20} aria-hidden="true" />
						Imóvel ativo
					</span>
					{p.negociacao.atualizadoEm && (
						<span className="font-semibold text-aba text-ink-mute leading-corrido">
							Atualizado em {diaEMes(p.negociacao.atualizadoEm)}
						</span>
					)}
				</div>
				<LinhaDoPredio predio={p.empreendimento} />
				{numeros.some(([, valor]) => valor) && (
					<dl className="flex gap-2.5 rounded-campo bg-surface px-3.5 py-2.5">
						{numeros.map(([rotulo, valor]) =>
							valor ? (
								<div key={rotulo} className="flex min-w-0 flex-1 flex-col gap-0.5 whitespace-nowrap">
									<dt className="font-semibold text-aba text-ink-mute leading-corrido">{rotulo}</dt>
									<dd className="font-bold text-corpo text-ink">{formatarReais(valor)}</dd>
								</div>
							) : null,
						)}
					</dl>
				)}
				<CartaoDoCorretor contato={p.contato} />
				<p className="flex gap-2.25 text-ink-mute text-nota">
					<Info size={20} aria-hidden="true" className="shrink-0" />
					{p.contato.pelaDw
						? 'Para trocar de imóvel, fale com a DW.'
						: 'Para trocar de imóvel, fale com seu corretor.'}
				</p>
				<h2 className="font-bold text-ink text-secao">Como está sua compra</h2>
				<ol className="flex flex-col">
					{p.etapas.map((e, i) => {
						const ultima = i === p.etapas.length - 1
						const textos = (
							<span className={`flex flex-1 flex-col gap-0.5 pt-px ${ultima ? '' : 'pb-3'}`}>
								<span
									className={`text-apoio ${e.estado === 'futuro' ? 'font-medium text-ink-mute' : 'font-bold text-ink'}`}
								>
									{e.titulo}
								</span>
								{e.detalhe && <span className="text-ink-soft text-nota">{e.detalhe}</span>}
							</span>
						)
						return (
							<li key={e.titulo} className="flex gap-3.5">
								<span className="flex w-6 shrink-0 flex-col items-center">
									<Ponto estado={e.estado} />
									{!ultima && <span aria-hidden="true" className="w-0.5 flex-1 bg-divider" />}
								</span>
								{e.titulo === 'Documentos' && p.aoAbrirDocumentos ? (
									<button type="button" onClick={p.aoAbrirDocumentos} className="flex flex-1 text-left">
										{textos}
										<ChevronRight size={22} aria-hidden="true" className="shrink-0 text-ink-mute" />
									</button>
								) : (
									textos
								)}
							</li>
						)
					})}
				</ol>
			</div>
		</TelaDeAba>
	)
}
