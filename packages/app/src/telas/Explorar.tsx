import {
	ChatCircle,
	ChatCircleDots,
	FileText,
	Hourglass,
	type Icon,
	MagnifyingGlass,
	ShieldCheck,
	UserCircle,
} from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import type { ItemDaVitrine } from '../api/tipos'
import type { Aviso as AvisoDoSino } from '../lib/avisos'
import { filtrarPorBairro } from '../lib/busca'
import { cliqueSimples } from '../lib/clique'
import { type FaixaDoExplorar, TEXTO_DA_FAIXA } from '../lib/faixa'
import { contagemDeImoveis, resumoDoCartao } from '../lib/imovel'
import { FRASE_DO_DESENHO, useDigitacao } from '../lib/saudacao'
import { Aviso } from '../ui/Aviso'
import { BarraDeBaixo } from '../ui/BarraDeBaixo'
import { Carregando } from '../ui/Carregando'
import { Foto } from '../ui/Foto'
import { PainelDeAvisos, Sino } from '../ui/Sino'

type Props = {
	/** A vitrine inteira; a busca filtra aqui. `undefined` enquanto lê. */
	itens: ItemDaVitrine[] | undefined
	busca: string
	aoBuscar: (busca: string) => void
	/** A faixa pelo estado da jornada (`faixaDoExplorar`). */
	faixa: FaixaDoExplorar | null
	/**
	 * A ação da faixa que tem uma: "Ver detalhes" da recusada (a 05J, PR F2) e "Confirmar identidade" (a 04A). Sem
	 * ela, a faixa fica só com o texto.
	 */
	aoAgirNaFaixa?: () => void
	aoAbrir: (id: string) => void
	/** A troca de aba pela barra de baixo (task 31). */
	aoIrPara: (caminho: string) => void
	/**
	 * A saudação do topo (task 114): o primeiro nome do cadastro (nulo para quem entrou pelo app), a frase desta
	 * abertura e se ela aparece digitada. Sem ela, a do desenho, parada: a das stories medidas na régua.
	 */
	saudacao?: { nome: string | null; frase: string; digitar: boolean; aguardando?: boolean }
	/**
	 * O sino do topo (task 112): os avisos de push deste aparelho, se o painel está aberto e quando abriu (a hora de cada
	 * aviso conta dali). Sem ele, o sino vazio e fechado: o das stories medidas na régua.
	 */
	sino?: SinoDoExplorar
	/** O botão da Duda, por cima da lista. Ausente com o chat desligado na API, e nas stories medidas na régua. */
	aoAbrirDuda?: () => void
}

export type SinoDoExplorar = {
	avisos: readonly AvisoDoSino[]
	aberto: boolean
	agora: number
	aoAlternar: () => void
	aoFechar: () => void
	aoVerAviso: () => void
}

const SAUDACAO_DO_DESENHO = { nome: null, frase: FRASE_DO_DESENHO, digitar: false }
const nada = () => {}
const SINO_VAZIO: SinoDoExplorar = {
	avisos: [],
	aberto: false,
	agora: 0,
	aoAlternar: nada,
	aoFechar: nada,
	aoVerAviso: nada,
}

/**
 * O sino no canto do topo (`O184o7` em `m4I76`) e, aberto, o painel por cima da busca e da lista (`K24kbd`). A camada cobre
 * a área que rola, mas não rola com ela (o bloco que a contém, o `relative` do Explorar, fica fora da rolagem): o topo
 * sobe com a lista e o sino fica no canto, à mão. O painel encolhe até a barra de baixo, e com muitos avisos a lista rola
 * dentro dele. No DOM, a camada fica logo depois do topo, para o Tab ir do sino ao painel antes da busca.
 *
 * Fecha pelo sino, pelo Esc (o foco volta ao sino), pelo toque fora e pelo foco que sai dos dois: o painel cobre a busca,
 * e o Tab que chegasse a ela a deixaria escondida. O Esc que outro controle já usou (`defaultPrevented`) não fecha junto.
 * A camada não pega toque: só o sino e o painel.
 */
function SinoDoTopo({ sino }: { sino: SinoDoExplorar }) {
	const camada = useRef<HTMLDivElement>(null)
	const botao = useRef<HTMLButtonElement>(null)
	const { aberto, aoFechar } = sino
	useEffect(() => {
		if (!aberto) return
		const fora = (e: PointerEvent) => {
			if (!camada.current?.contains(e.target as Node)) aoFechar()
		}
		const tecla = (e: KeyboardEvent) => {
			if (e.key !== 'Escape' || e.defaultPrevented) return
			aoFechar()
			botao.current?.focus({ preventScroll: true })
		}
		// sem destino (o toque num pedaço do painel que não pega foco), o painel fica: o toque fora é do `pointerdown`
		const saiu = (e: FocusEvent) => {
			const destino = e.relatedTarget as Node | null
			if (destino && !camada.current?.contains(destino)) aoFechar()
		}
		const elemento = camada.current
		document.addEventListener('pointerdown', fora)
		document.addEventListener('keydown', tecla)
		elemento?.addEventListener('focusout', saiu)
		return () => {
			document.removeEventListener('pointerdown', fora)
			document.removeEventListener('keydown', tecla)
			elemento?.removeEventListener('focusout', saiu)
		}
	}, [aberto, aoFechar])
	return (
		<div ref={camada} className="pointer-events-none absolute inset-0 z-10">
			<div className="flex h-full flex-col items-end gap-2 px-6 pt-0.75 pb-2">
				<Sino avisos={sino.avisos} aberto={aberto} aoAlternar={sino.aoAlternar} botao={botao} />
				{aberto && <PainelDeAvisos avisos={sino.avisos} agora={sino.agora} aoVerAviso={sino.aoVerAviso} />}
			</div>
		</div>
	)
}

/**
 * "Olá, Ana!" e a frase, letra por letra, com o cursor piscando. O leitor de tela lê a saudação inteira de uma vez
 * (`sr-only`), e a digitada é só da tela. A frase inteira fica invisível por baixo, guardando o lugar: a altura não pula
 * a cada linha nova, e parada a tela é a mesma do desenho.
 */
function Saudacao({
	nome,
	frase,
	digitar,
	aguardando = false,
}: {
	nome: string | null
	frase: string
	digitar: boolean
	aguardando?: boolean
}) {
	// com o nome ainda a caminho, a digitação não começa: senão o "Olá!" viraria "Olá, Ana!" no meio da animação
	const { letras, cursor } = useDigitacao(frase, digitar && !aguardando)
	const ola = nome ? `Olá, ${nome}!` : 'Olá!'
	if (aguardando)
		return (
			<h1 className="wrap-anywhere font-extrabold text-2xl leading-tight">
				<span className="invisible">{`${ola} ${frase}`}</span>
			</h1>
		)
	return (
		<h1 className="wrap-anywhere font-extrabold text-2xl leading-tight text-ink">
			<span className="sr-only">{`${ola} ${frase}`}</span>
			<span aria-hidden="true" className="relative block">
				<span className="invisible">{`${ola} ${frase}`}</span>
				<span className="absolute inset-0">
					{`${ola} ${frase.slice(0, letras)}`}
					{cursor && (
						<span className="cursor-da-saudacao ml-0.5 inline-block h-5 w-0.75 align-text-bottom bg-ink" />
					)}
				</span>
			</span>
		</h1>
	)
}

/** O ícone, o tom e a ação de cada faixa, como no pen: `b5q7L`, `pTiTg`, `t29Pre`, `c3IGs` e `hD8oM`. */
const DESENHO_DA_FAIXA: Record<
	FaixaDoExplorar,
	{ icone: Icon; tom: 'atencao' | 'informacao'; acao?: string }
> = {
	IDENTIDADE_EM_BREVE: { icone: ShieldCheck, tom: 'atencao' },
	CONFIRME_A_IDENTIDADE: { icone: ShieldCheck, tom: 'atencao', acao: 'Confirmar identidade' },
	CONTINUE_A_PREAPROVACAO: { icone: FileText, tom: 'atencao', acao: 'Continuar pré-aprovação' },
	EM_ANALISE: { icone: Hourglass, tom: 'informacao' },
	RECUSADA: { icone: ChatCircle, tom: 'atencao', acao: 'Ver detalhes' },
	COMPLETE_OS_DADOS: { icone: UserCircle, tom: 'atencao', acao: 'Completar dados' },
}

export const caminhoDoImovel = (id: string) => `/imoveis/${encodeURIComponent(id)}`

/**
 * 13 · Explorar (`m4I76`, com o topo colorido da task 109) e as variantes com a faixa (`b5q7L`, `pTiTg`, `t29Pre`, `c3IGs`, `hD8oM`): a saudação (com o nome quando o cadastro tem, e a frase digitada da task 114), o sino de notificações (task 112), a busca por
 * bairro e a lista de cartões de largura cheia, sem preço, estágio nem selo (a vitrine não traz nenhum, Ruling da PR
 * B). O cabeçalho e a busca ficam; a lista rola por baixo deles, até a barra de baixo (`data-rola`, para a roda do mouse
 * na margem: `lib/rodaNaMargem.ts`).
 */
export function Explorar({
	itens,
	busca,
	aoBuscar,
	faixa,
	aoAgirNaFaixa,
	aoAbrir,
	aoIrPara,
	saudacao = SAUDACAO_DO_DESENHO,
	sino = SINO_VAZIO,
	aoAbrirDuda,
}: Props) {
	const visiveis = itens ? filtrarPorBairro(itens, busca) : []
	const buscando = busca.trim() !== ''
	const [faixaAberta, setFaixaAberta] = useState(false)
	return (
		<main className="flex h-full flex-col bg-surface">
			{/* o entalhe não rola com o topo: fica fixo, na cor dele */}
			<div className="topo-seguro shrink-0 bg-green-soft" />
			{/* a área que rola, e o bloco em que a camada do sino se mede (sem rolar com ela) */}
			<div className="relative flex min-h-0 flex-1 flex-col">
				<div data-rola className="min-h-0 flex-1 overflow-y-auto">
					<header>
						<div className="rounded-b-topo bg-green-soft">
							<div className="relative min-h-58.5 overflow-hidden pb-12">
								<div className="relative z-10 ml-6 flex w-5/12 flex-col gap-2 pt-5">
									<Saudacao {...saudacao} />
									<p className="font-medium text-ink-soft text-nota leading-aviso">
										Imóveis da DW com parcela que cabe no bolso.
									</p>
								</div>
								<img
									src="/mascote/cliente-explorar.png"
									alt=""
									className="absolute right-0 bottom-0 h-45.75 w-1/2 max-w-50 object-contain object-bottom"
								/>
							</div>
						</div>
						<SinoDoTopo sino={sino} />
						<div className="relative -mt-8.5 px-6 pb-3">
							<label className="flex h-14 items-center gap-3 rounded-busca bg-surface px-4.5 shadow-busca focus-within:outline-2 focus-within:outline-navy">
								<MagnifyingGlass
									weight="bold"
									size={22}
									aria-hidden="true"
									className="shrink-0 text-green-dark"
								/>
								<input
									type="search"
									aria-label="Buscar por bairro"
									placeholder="Buscar por bairro"
									value={busca}
									onChange={e => aoBuscar(e.target.value)}
									className="min-w-0 flex-1 bg-transparent font-medium text-apoio text-ink leading-natural outline-none placeholder:text-ink-mute"
								/>
							</label>
						</div>
					</header>
					{faixa && (
						<div className="flex flex-col items-start gap-2 px-6 pt-3">
							<button
								type="button"
								aria-label="Aviso sobre a sua pré-aprovação"
								aria-expanded={faixaAberta}
								onClick={() => setFaixaAberta(a => !a)}
								className={`toque-44 flex size-8 items-center justify-center rounded-full ${DESENHO_DA_FAIXA[faixa].tom === 'informacao' ? 'bg-navy-soft text-navy' : 'bg-warn-soft text-warn-text'}`}
							>
								{(() => {
									const Icone = DESENHO_DA_FAIXA[faixa].icone
									return <Icone size={18} aria-hidden="true" />
								})()}
							</button>
							{faixaAberta && (
								<Aviso
									icone={DESENHO_DA_FAIXA[faixa].icone}
									tom={DESENHO_DA_FAIXA[faixa].tom}
									acao={
										DESENHO_DA_FAIXA[faixa].acao &&
										aoAgirNaFaixa && (
											<button
												type="button"
												onClick={aoAgirNaFaixa}
												className="self-start font-extrabold text-corpo text-warn-text leading-natural"
											>
												{DESENHO_DA_FAIXA[faixa].acao}
											</button>
										)
									}
								>
									{TEXTO_DA_FAIXA[faixa]}
								</Aviso>
							)}
						</div>
					)}
					<section aria-labelledby="titulo-da-lista" className="flex flex-col gap-3.5 pt-2">
						<div className="flex items-end justify-between px-6">
							<h2 id="titulo-da-lista" className="font-bold text-ink text-secao">
								Todos os apartamentos
							</h2>
							{itens && (
								<p className="text-ink-mute text-nota leading-natural">
									{contagemDeImoveis(visiveis.length)}
								</p>
							)}
						</div>
						<div className="flex flex-col gap-3.5 px-6 pb-6" aria-busy={!itens || undefined}>
							{!itens && <Carregando texto="Carregando os imóveis…" />}
							{itens && visiveis.length === 0 && (
								<p className="text-apoio text-ink-soft">
									{buscando
										? 'Nenhum imóvel neste bairro.'
										: 'Nenhum imóvel disponível agora. Volte em breve.'}
								</p>
							)}
							{visiveis.map(item => (
								<a
									key={item.id}
									href={caminhoDoImovel(item.id)}
									onClick={e => {
										if (!cliqueSimples(e)) return
										e.preventDefault()
										aoAbrir(item.id)
									}}
									className="flex flex-col gap-3 overflow-hidden rounded-cartao bg-surface pb-4 shadow-cartao"
								>
									<Foto src={(item.fotos ?? [])[0]} className="h-42 w-full" />
									<div className="flex flex-col gap-1.5 px-4">
										<span className="h-6 truncate font-bold text-campo text-ink leading-tight">
											{item.nome}
										</span>
										<span className="h-5 truncate font-medium text-ink-soft text-legenda leading-natural">
											{resumoDoCartao(item)}
										</span>
									</div>
								</a>
							))}
						</div>
					</section>
				</div>
			</div>
			{aoAbrirDuda && (
				<div className="relative">
					<button
						type="button"
						onClick={aoAbrirDuda}
						className="absolute right-6 bottom-4 flex h-12 items-center gap-2 rounded-full bg-green-dark px-5 font-bold text-corpo text-surface shadow-cartao"
					>
						<ChatCircleDots weight="bold" size={22} aria-hidden="true" />
						Tirar dúvida
					</button>
				</div>
			)}
			<BarraDeBaixo ativa="explorar" aoIr={aoIrPara} />
		</main>
	)
}
