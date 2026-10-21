import { FileText, Hourglass, type LucideIcon, MessageCircle, Search, ShieldCheck } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { ItemDaVitrine } from '../api/tipos'
import { filtrarPorBairro } from '../lib/busca'
import { cliqueSimples } from '../lib/clique'
import { type FaixaDoExplorar, TEXTO_DA_FAIXA } from '../lib/faixa'
import { contagemDeImoveis, resumoDoCartao } from '../lib/imovel'
import { Aviso } from '../ui/Aviso'
import { BarraDeBaixo } from '../ui/BarraDeBaixo'
import { Foto } from '../ui/Foto'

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
}

/** O ícone, o tom e a ação de cada faixa, como no pen: `b5q7L`, `pTiTg`, `t29Pre`, `c3IGs` e `hD8oM`. */
const DESENHO_DA_FAIXA: Record<
	FaixaDoExplorar,
	{ icone: LucideIcon; tom: 'atencao' | 'informacao'; acao?: string }
> = {
	IDENTIDADE_EM_BREVE: { icone: ShieldCheck, tom: 'atencao' },
	CONFIRME_A_IDENTIDADE: { icone: ShieldCheck, tom: 'atencao', acao: 'Confirmar identidade' },
	CONTINUE_A_PREAPROVACAO: { icone: FileText, tom: 'atencao', acao: 'Continuar pré-aprovação' },
	EM_ANALISE: { icone: Hourglass, tom: 'informacao' },
	RECUSADA: { icone: MessageCircle, tom: 'atencao', acao: 'Ver detalhes' },
}

export const caminhoDoImovel = (id: string) => `/imoveis/${encodeURIComponent(id)}`

/**
 * 13 · Explorar (`m4I76`) e as variantes com a faixa (`b5q7L`, `pTiTg`, `t29Pre`, `c3IGs`, `hD8oM`): a saudação sem nome (o cadastro não tem), a busca por
 * bairro e a lista de cartões de largura cheia, sem preço, estágio nem selo (a vitrine não traz nenhum, Ruling da PR
 * B). O cabeçalho, a faixa e a busca ficam presos no topo e a lista passa por baixo deles, até a barra de baixo, nos dois
 * tamanhos. No celular quem rola é a lista (`.miolo-que-rola`); no computador (task 106.2) rola o documento, o
 * cabeçalho fica `sticky` (`.topo-preso`) e a altura dele vai para `--altura-do-topo`, que o `scroll-padding-top` do
 * documento usa para o foco do teclado não ficar atrás dele.
 */
export function Explorar({ itens, busca, aoBuscar, faixa, aoAgirNaFaixa, aoAbrir, aoIrPara }: Props) {
	const topo = useRef<HTMLElement>(null)
	// a faixa entra e sai com o estado da jornada, e o texto dela quebra de um jeito em cada largura: mede sempre
	useEffect(() => {
		const el = topo.current
		if (!el || typeof ResizeObserver === 'undefined') return
		const raiz = document.documentElement
		const medir = () => raiz.style.setProperty('--altura-do-topo', `${el.getBoundingClientRect().height}px`)
		medir()
		const observador = new ResizeObserver(medir)
		observador.observe(el)
		return () => {
			observador.disconnect()
			raiz.style.removeProperty('--altura-do-topo')
		}
	}, [])
	const visiveis = itens ? filtrarPorBairro(itens, busca) : []
	const buscando = busca.trim() !== ''
	return (
		<main className="tela-da-janela topo-seguro flex h-full flex-col bg-bg-warm">
			<header ref={topo} className="topo-preso shrink-0">
				<div className="px-6 pt-1">
					<h1 className="font-bold text-ink text-saudacao">Olá!</h1>
				</div>
				{faixa && (
					<div className="px-6 pt-3.5">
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
					</div>
				)}
				<div className="px-6 pt-4.5">
					<label className="flex h-13 items-center gap-2.5 rounded-campo bg-surface-warm px-4 focus-within:outline-2 focus-within:outline-navy">
						<Search size={20} aria-hidden="true" className="shrink-0 text-ink-mute" />
						<input
							type="search"
							aria-label="Buscar por bairro"
							placeholder="Buscar por bairro"
							value={busca}
							onChange={e => aoBuscar(e.target.value)}
							className="min-w-0 flex-1 bg-transparent text-apoio text-ink leading-natural outline-none placeholder:text-ink-mute"
						/>
					</label>
				</div>
			</header>
			<section
				aria-labelledby="titulo-da-lista"
				className="miolo-que-rola flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto pt-5.5"
			>
				<div className="flex items-end justify-between px-6">
					<h2 id="titulo-da-lista" className="font-bold text-ink text-secao">
						Todos os apartamentos
					</h2>
					{itens && (
						<p className="text-ink-mute text-nota leading-natural">{contagemDeImoveis(visiveis.length)}</p>
					)}
				</div>
				<div className="flex flex-col gap-3.5 px-6 pb-6" aria-busy={!itens || undefined}>
					{!itens && <p className="text-apoio text-ink-mute">Carregando os imóveis…</p>}
					{itens && visiveis.length === 0 && (
						<p className="text-apoio text-ink-soft">
							{buscando ? 'Nenhum imóvel neste bairro.' : 'Nenhum imóvel disponível agora. Volte em breve.'}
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
							className="flex flex-col gap-1.5 rounded-cartao bg-surface px-3 pb-3.5 shadow-cartao"
						>
							<Foto src={(item.fotos ?? [])[0]} className="h-33 w-full rounded-2xl" />
							<span className="h-6 truncate font-bold text-campo text-ink leading-tight">{item.nome}</span>
							<span className="h-5 truncate font-medium text-ink-soft text-legenda leading-natural">
								{resumoDoCartao(item)}
							</span>
						</a>
					))}
				</div>
			</section>
			<BarraDeBaixo ativa="explorar" aoIr={aoIrPara} />
		</main>
	)
}
