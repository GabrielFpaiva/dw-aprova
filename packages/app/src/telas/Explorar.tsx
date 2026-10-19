import { Search, ShieldCheck } from 'lucide-react'
import type { ItemDaVitrine } from '../api/tipos'
import { filtrarPorBairro } from '../lib/busca'
import { cliqueSimples } from '../lib/clique'
import { contagemDeImoveis, resumoDoCartao } from '../lib/imovel'
import { Aviso } from '../ui/Aviso'
import { BarraDeBaixo } from '../ui/BarraDeBaixo'
import { Foto } from '../ui/Foto'

export const AVISO_DE_IDENTIDADE =
	'Em breve você confirma sua identidade por aqui. Enquanto isso, veja os imóveis.'

type Props = {
	/** A vitrine inteira; a busca filtra aqui. `undefined` enquanto lê. */
	itens: ItemDaVitrine[] | undefined
	busca: string
	aoBuscar: (busca: string) => void
	/** A jornada parada na identidade ou na pré-aprovação (frente 4): a faixa da decisão 3 da spec. */
	avisoDeIdentidade: boolean
	aoAbrir: (id: string) => void
	/** A troca de aba pela barra de baixo (task 31). */
	aoIrPara: (caminho: string) => void
}

export const caminhoDoImovel = (id: string) => `/imoveis/${encodeURIComponent(id)}`

/**
 * 13 · Explorar (`m4I76`) e a variante com a faixa (`b5q7L`): a saudação sem nome (o cadastro não tem), a busca por
 * bairro e a lista de cartões de largura cheia, sem preço, estágio nem selo (a vitrine não traz nenhum, Ruling da PR
 * B). O cabeçalho e a busca ficam; a lista rola por baixo deles, até a barra de baixo.
 */
export function Explorar({ itens, busca, aoBuscar, avisoDeIdentidade, aoAbrir, aoIrPara }: Props) {
	const visiveis = itens ? filtrarPorBairro(itens, busca) : []
	const buscando = busca.trim() !== ''
	return (
		<main className="topo-seguro flex h-full flex-col bg-bg-warm">
			<div className="px-6 pt-1">
				<h1 className="font-bold text-ink text-saudacao">Olá!</h1>
			</div>
			{avisoDeIdentidade && (
				<div className="px-6 pt-3.5">
					<Aviso icone={ShieldCheck}>{AVISO_DE_IDENTIDADE}</Aviso>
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
			<section
				aria-labelledby="titulo-da-lista"
				className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto pt-5.5"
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
