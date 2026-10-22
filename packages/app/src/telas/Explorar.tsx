import {
	ChatCircle,
	FileText,
	Hourglass,
	type Icon,
	MagnifyingGlass,
	ShieldCheck,
} from '@phosphor-icons/react'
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
	{ icone: Icon; tom: 'atencao' | 'informacao'; acao?: string }
> = {
	IDENTIDADE_EM_BREVE: { icone: ShieldCheck, tom: 'atencao' },
	CONFIRME_A_IDENTIDADE: { icone: ShieldCheck, tom: 'atencao', acao: 'Confirmar identidade' },
	CONTINUE_A_PREAPROVACAO: { icone: FileText, tom: 'atencao', acao: 'Continuar pré-aprovação' },
	EM_ANALISE: { icone: Hourglass, tom: 'informacao' },
	RECUSADA: { icone: ChatCircle, tom: 'atencao', acao: 'Ver detalhes' },
}

export const caminhoDoImovel = (id: string) => `/imoveis/${encodeURIComponent(id)}`

/**
 * 13 · Explorar (`m4I76`, com o topo colorido da task 109) e as variantes com a faixa (`b5q7L`, `pTiTg`, `t29Pre`, `c3IGs`, `hD8oM`): a saudação sem nome (o cadastro não tem), a busca por
 * bairro e a lista de cartões de largura cheia, sem preço, estágio nem selo (a vitrine não traz nenhum, Ruling da PR
 * B). O cabeçalho e a busca ficam; a lista rola por baixo deles, até a barra de baixo (`data-rola`, para a roda do mouse
 * na margem: `lib/rodaNaMargem.ts`).
 */
export function Explorar({ itens, busca, aoBuscar, faixa, aoAgirNaFaixa, aoAbrir, aoIrPara }: Props) {
	const visiveis = itens ? filtrarPorBairro(itens, busca) : []
	const buscando = busca.trim() !== ''
	return (
		<main className="flex h-full flex-col bg-surface">
			<header className="shrink-0">
				<div className="topo-seguro rounded-b-topo bg-green-soft">
					<div className="relative h-58.5 overflow-hidden">
						<div className="absolute top-2 left-6 flex w-5/12 flex-col gap-2">
							<h1 className="font-extrabold text-boas-vindas text-ink">Olá! Qual será o seu lar?</h1>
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
			<section
				aria-labelledby="titulo-da-lista"
				data-rola
				className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto pt-2"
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
							className="flex flex-col gap-3 overflow-hidden rounded-cartao bg-surface pb-4 shadow-cartao"
						>
							<Foto src={(item.fotos ?? [])[0]} className="h-42 w-full" />
							<div className="flex flex-col gap-1.5 px-4">
								<span className="h-6 truncate font-bold text-campo text-ink leading-tight">{item.nome}</span>
								<span className="h-5 truncate font-medium text-ink-soft text-legenda leading-natural">
									{resumoDoCartao(item)}
								</span>
							</div>
						</a>
					))}
				</div>
			</section>
			<BarraDeBaixo ativa="explorar" aoIr={aoIrPara} />
		</main>
	)
}
