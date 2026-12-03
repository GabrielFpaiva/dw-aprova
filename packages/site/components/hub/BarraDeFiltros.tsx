'use client'

import { ChevronDown, Funnel, type LucideIcon, X } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { type MouseEvent, type ReactNode, useId, useRef, useState } from 'react'
import {
	type DimensaoDaBarra,
	filtrosLigados,
	mostrarLimparTudo,
	mudancasDeLimparTudo,
	textoDoTotal,
} from '@/lib/hub/barraDeFiltros'
import type { MudancaDeFiltros } from '@/lib/hub/filtrosNaUrl'
import { BotaoDeOrdem, type BotaoDeOrdemProps } from './BotaoDeOrdem'
import { Busca } from './Busca'
import { FolhaDeFiltros } from './FolhaDeFiltros'

/** Uma dimensão de filtro da barra: o que as regras de `barraDeFiltros.ts` usam, mais o ícone do painel. */
export interface DimensaoDoFiltro extends DimensaoDaBarra {
	icone: LucideIcon
}

/** O "N de M" da barra e o "Ver N <unidade>" do rodapé da folha. */
export interface TotalDaBarra {
	/** A contagem da leitura; indefinida enquanto a lista relê (ou na API de antes, sem `pagina`). */
	total?: number
	/** A contagem da aba, para o "de M". */
	daAba?: number
	/** ['lead', 'leads'], ['cliente', 'clientes'], ['pessoa', 'pessoas'], ['processo', 'processos']. */
	unidade: readonly [string, string]
	/** A leitura falhou: o rodapé da folha diz "Não foi possível contar". */
	erro?: boolean
}

export interface BarraDeFiltrosProps {
	/** As `Abas` da tela: a barra as traz na 1ª linha ("numa barra só", C-2). */
	abas?: ReactNode
	/** Vazio: sem o botão "Filtrar"/"Filtros" e sem o painel (a B02). */
	dimensoes: readonly DimensaoDoFiltro[]
	/** A `trocar` de `useFiltrosNaUrl`. */
	aoTrocar: (mudancas: MudancaDeFiltros) => void
	busca?: { placeholder: string; valor: string; aoMudar: (texto: string) => void }
	total?: TotalDaBarra
	ordem?: BotaoDeOrdemProps
	/** O "Selecionar" do lote da A02 (#376): um botão só, com o rótulo por CSS. */
	extra?: ReactNode
}

const FILTRAR = '[data-slot="filtrar"]'
const TIRAR = '[data-slot="tirar-filtro"]'
const CAMPO_DA_BUSCA = '[data-slot="busca"] input'

/** A barra em volta do botão clicado: é nela que o foco procura para onde ir depois que o botão some. */
const barraDo = (evento: MouseEvent<HTMLElement>) =>
	evento.currentTarget.closest<HTMLElement>('[data-slot="barra-de-filtros"]')

/** "Origem: Instagram" → o nome ("Origem:") e o valor ("Instagram"), que o chip pinta diferente. */
function partesDoChip(rotulo: string): [string, string] {
	const i = rotulo.indexOf(': ')
	return i < 0 ? ['', rotulo] : [rotulo.slice(0, i + 1), rotulo.slice(i + 2)]
}

/**
 * A barra de filtros das listas do Hub (125-A, C-2; C · Barra de filtros, Z3haB): as abas na 1ª linha e, na de
 * baixo, a busca, o botão "Filtrar (n)", o "N de M", a ordem e o extra, sempre numa linha só a partir de 901 px
 * (a caixa da busca encolhe antes de qualquer controle descer). Os chips removíveis e o "Limpar tudo" têm a linha
 * deles, abaixo, que só existe com chip ou busca; a ordem do DOM (e a do Tab) é a da tela: os controles, depois os
 * chips e o "Limpar tudo". No celular são três faixas na mesma ordem, sem `order`: busca e Filtros; "N de M", ordem
 * e extra; chips e "Limpar tudo".
 *
 * O filtro é UM botão (D-17): ele abre o `FolhaDeFiltros`, que é painel ancorado sob ele no desktop e folha de baixo
 * no celular, pelo CSS. O rótulo também troca pelo CSS ("Filtrar (n)" e "Filtros (n)" no mesmo botão): nada aqui lê
 * a largura da janela, e cruzar 900 px com a folha aberta não a desmonta. Os `Seletor` das dimensões não existem na
 * barra.
 *
 * Tirar um chip leva o foco ao chip seguinte, ou ao "Filtrar" se era o último; o "Limpar tudo" o leva à busca
 * (e zera o campo na hora, L-1). Os dois com `preventScroll`: o botão que tinha o foco some com a releitura.
 */
export function BarraDeFiltros({
	abas,
	dimensoes,
	aoTrocar,
	busca,
	total,
	ordem,
	extra,
}: BarraDeFiltrosProps) {
	const [aberto, setAberto] = useState(false)
	const gatilho = useRef<HTMLButtonElement>(null)
	const idDaFolha = useId()

	const chips = filtrosLigados(dimensoes)
	const n = chips.length
	const comLimpar = mostrarLimparTudo(n, busca?.valor ?? '')
	const texto = total ? textoDoTotal(total.total, total.daAba, total.unidade) : null
	const fimDoNumero = texto?.indexOf(' ') ?? -1

	const limpar = () => {
		// o campo zera na hora: com a URL ainda sem busca, a troca não muda nada e o texto velho voltaria (L-1, C-8)
		busca?.aoMudar('')
		aoTrocar(mudancasDeLimparTudo(dimensoes))
	}

	const limparNaBarra = (evento: MouseEvent<HTMLButtonElement>) => {
		const barra = barraDo(evento)
		const alvo =
			barra?.querySelector<HTMLElement>(CAMPO_DA_BUSCA) ?? barra?.querySelector<HTMLElement>(FILTRAR)
		alvo?.focus({ preventScroll: true })
		limpar()
	}

	const tirar = (indice: number, evento: MouseEvent<HTMLButtonElement>) => {
		const chave = chips[indice]?.chave ?? ''
		const barra = barraDo(evento)
		// o seguinte que fica: a mesma chave em duas dimensões some junto (L-1)
		const seguinte = chips.findIndex((chip, j) => j > indice && chip.chave !== chave)
		const alvo =
			seguinte < 0
				? barra?.querySelector<HTMLElement>(FILTRAR)
				: barra?.querySelectorAll<HTMLElement>(TIRAR)[seguinte]
		alvo?.focus({ preventScroll: true })
		aoTrocar({ [chave]: null })
	}

	return (
		<div className="dwhub-barra-de-filtros" data-slot="barra-de-filtros">
			{abas}
			<div className="dwhub-barra-de-filtros-linha">
				{busca ? (
					// a caixa em volta da busca é quem cede no celular: a largura do pen (300) vem inline, do `Busca`
					<div className="dwhub-barra-de-filtros-busca">
						<Busca
							placeholder={busca.placeholder}
							largura={300}
							valor={busca.valor}
							aoMudar={busca.aoMudar}
						/>
					</div>
				) : null}
				{dimensoes.length > 0 ? (
					<div className="dwhub-filtrar-raiz">
						<button
							ref={gatilho}
							type="button"
							className="dwhub-seletor dwhub-filtrar"
							data-slot="filtrar"
							data-ativo={n > 0 ? '' : undefined}
							aria-haspopup="dialog"
							aria-expanded={aberto}
							aria-controls={aberto ? idDaFolha : undefined}
							onClick={() => setAberto(true)}
						>
							<Funnel className="dwhub-seletor-icone" size={17} />
							<span className="dwhub-filtrar-largo">{n > 0 ? `Filtrar (${n})` : 'Filtrar'}</span>
							<span className="dwhub-filtrar-estreito">{n > 0 ? `Filtros (${n})` : 'Filtros'}</span>
							<ChevronDown className="dwhub-seletor-seta" size={16} />
						</button>
						<AnimatePresence>
							{aberto ? (
								<FolhaDeFiltros
									key="folha"
									id={idDaFolha}
									dimensoes={dimensoes}
									aoTrocar={aoTrocar}
									total={total}
									aoLimpar={comLimpar ? limpar : undefined}
									aoFechar={() => setAberto(false)}
									focoDeRetorno={() => gatilho.current}
								/>
							) : null}
						</AnimatePresence>
					</div>
				) : null}
				{texto || ordem || extra ? (
					<div className="dwhub-barra-de-filtros-resumo">
						<span className="dwhub-barra-de-filtros-espaco" />
						{texto ? (
							<p className="dwhub-barra-de-filtros-total">
								<strong className="dwhub-barra-de-filtros-numero">{texto.slice(0, fimDoNumero)}</strong>
								{texto.slice(fimDoNumero)}
							</p>
						) : null}
						{ordem ? <BotaoDeOrdem {...ordem} /> : null}
						{extra ? <div className="dwhub-barra-de-filtros-extra">{extra}</div> : null}
					</div>
				) : null}
				{n > 0 || comLimpar ? (
					<div className="dwhub-barra-de-filtros-segunda">
						{n > 0 ? (
							<div className="dwhub-barra-de-filtros-chips">
								{chips.map((chip, i) => {
									const [nome, valor] = partesDoChip(chip.rotulo)
									return (
										<span key={`${chip.chave}|${chip.rotulo}`} className="dwhub-chip-de-filtro">
											<span className="dwhub-chip-de-filtro-nome">{nome}</span>{' '}
											<span className="dwhub-chip-de-filtro-valor">{valor}</span>
											<button
												type="button"
												className="dwhub-chip-de-filtro-tirar"
												data-slot="tirar-filtro"
												aria-label={`Tirar o filtro ${chip.rotulo}`}
												onClick={evento => tirar(i, evento)}
											>
												<X size={14} aria-hidden />
											</button>
										</span>
									)
								})}
							</div>
						) : null}
						{comLimpar ? (
							<button
								type="button"
								className="dwhub-link dwhub-barra-de-filtros-limpar"
								data-slot="limpar-tudo"
								onClick={limparNaBarra}
							>
								Limpar tudo
							</button>
						) : null}
					</div>
				) : null}
			</div>
		</div>
	)
}
