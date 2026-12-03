'use client'

import { X } from 'lucide-react'
import { useIsPresent } from 'motion/react'
import { type MouseEvent, useEffect, useLayoutEffect, useRef } from 'react'
import { filtrosLigados, textoDoTotal } from '@/lib/hub/barraDeFiltros'
import type { MudancaDeFiltros } from '@/lib/hub/filtrosNaUrl'
import type { DimensaoDoFiltro, TotalDaBarra } from './BarraDeFiltros'
import { Botao } from './Botao'
import { CartaoDoDialogo, FundoDoDialogo, useFocoDoDialogo, useIdsDoDialogo } from './Dialogo'

export interface FolhaDeFiltrosProps {
	/** O `id` do diálogo, que o botão "Filtrar (n)" aponta no `aria-controls`. */
	id: string
	dimensoes: readonly DimensaoDoFiltro[]
	/** A `trocar` de `useFiltrosNaUrl`: cada escolha aplica na hora (D-12), sem rascunho. */
	aoTrocar: (mudancas: MudancaDeFiltros) => void
	total?: TotalDaBarra
	/** O "Limpar tudo" do topo; sem ele (nada a limpar), o botão não aparece. */
	aoLimpar?: () => void
	/** Esc, ✕, "Ver N" e o toque fora. */
	aoFechar: () => void
	/** Para onde o foco volta se o botão que abriu saiu da página (`useFocoDoDialogo`). */
	focoDeRetorno?: () => HTMLElement | null
}

/** O que `prenderOFundo` precisa de um nó: o pai, os filhos e o `inert`. */
export interface NoDoFundo {
	readonly tagName: string
	readonly parentElement: NoDoFundo | null
	readonly children: ArrayLike<object>
}

/**
 * Deixa inerte tudo o que não leva ao diálogo: subindo dele até o `body`, os irmãos de cada nível. O diálogo mora
 * dentro da tela (ancorado sob o botão), então marcar a tela inteira o deixaria inerte junto. Devolve a soltura, que
 * tira o `inert` só de quem ele pôs: o que já estava inerte (a tela debaixo da splash) continua.
 */
export function prenderOFundo(alvo: NoDoFundo): () => void {
	const presos: { inert: boolean }[] = []
	for (let no = alvo; no.parentElement && no.tagName !== 'BODY'; no = no.parentElement) {
		for (const irmao of Array.from(no.parentElement.children)) {
			if (irmao === no || !('inert' in irmao) || irmao.inert) continue
			const preso = irmao as { inert: boolean }
			preso.inert = true
			presos.push(preso)
		}
	}
	return () => {
		for (const preso of presos) preso.inert = false
	}
}

/** O clique fora do cartão (no fundo) fecha; dentro, não. */
export function oToqueFoiFora(cartao: { contains(no: never): boolean } | null, alvo: unknown): boolean {
	return !!cartao && !cartao.contains(alvo as never)
}

/** A folga entre a borda do painel e a borda da janela. */
const FOLGA_DO_PAINEL = 16
/** O vão entre o botão e o painel (o `--espaco-2` do CSS). */
const VAO_DO_PAINEL = 8
/** A altura mínima do painel, quando a janela a comporta: abaixo disso as opções não se alcançam. */
const PISO_DO_PAINEL = 240

/** Onde o painel do desktop fica e quanto ele pode ter de altura. */
export interface PosicaoDoPainel {
	lado: 'baixo' | 'cima'
	/** O `max-height` do painel. */
	altura: number
	/** O quanto o painel invade o botão para caber quando nem o maior dos lados tem o piso (0 se cabe). */
	recuo: number
}

/**
 * O lado e a altura do painel do desktop, dada a caixa do botão: com a página travada, o que passasse da janela (o
 * "Ver N" do rodapé) ficaria fora de alcance, e o botão pode estar em qualquer altura (na A02, abaixo dos
 * indicadores; no celular deitado, quase no pé). Abre para cima quando embaixo sobra menos que o piso e em cima
 * sobra mais. A altura é o que sobra do lado escolhido, com o piso de 240 px quando a janela o comporta; se o lado
 * não o dá, o painel recua sobre o botão (`recuo`) em vez de sair da janela.
 */
export function posicaoDoPainel(
	botao: { top: number; bottom: number },
	alturaDaJanela: number,
): PosicaoDoPainel {
	const embaixo = alturaDaJanela - botao.bottom - VAO_DO_PAINEL - FOLGA_DO_PAINEL
	const emCima = botao.top - VAO_DO_PAINEL - FOLGA_DO_PAINEL
	const lado = embaixo < PISO_DO_PAINEL && emCima > embaixo ? 'cima' : 'baixo'
	const sobra = Math.max(0, lado === 'cima' ? emCima : embaixo)
	const piso = Math.min(PISO_DO_PAINEL, Math.max(0, alturaDaJanela - 2 * FOLGA_DO_PAINEL))
	const altura = Math.max(sobra, piso)
	return { lado, altura, recuo: altura - sobra }
}

/** O "Ver N <unidade>" do rodapé; relendo ou com a leitura em erro, "Ver <plural>" sem número. */
function rotuloDoVer(total: TotalDaBarra | undefined): string {
	if (!total) return 'Fechar'
	const contagem = total.erro ? null : textoDoTotal(total.total, undefined, total.unidade)
	return `Ver ${contagem ?? total.unidade[1]}`
}

/** As opções de uma dimensão com o "todos" na frente; id repetido, o primeiro vence (L-1). */
function opcoesDaDimensao(dimensao: DimensaoDoFiltro) {
	const todas = [{ id: '', rotulo: dimensao.todos }, ...dimensao.opcoes]
	return todas.filter((opcao, i) => todas.findIndex(o => o.id === opcao.id) === i)
}

/**
 * Os filtros de uma lista (125-A, D-17, C-6): UM componente nas duas larguras. No desktop é o painel ancorado sob o
 * botão "Filtrar (n)"; abaixo de 900 px, a folha de baixo. Quem decide a posição é o CSS (`catalogo.css`): cruzar
 * 900 px com ele aberto só o move, sem desmontar (o foco, a escolha e a rolagem ficam).
 *
 * É um diálogo: o foco entra no título, o Tab fica dentro, Esc, ✕, "Ver N" e o toque fora fecham e devolvem o foco ao
 * botão (`useFocoDoDialogo`, com `preventScroll`); o fundo fica `inert`, e a página atrás não rola
 * (`html:has(.dwhub-fundo-escurecido)`). Cada escolha troca a URL na hora (D-12); o "Ver N" só fecha.
 */
export function FolhaDeFiltros({
	id,
	dimensoes,
	aoTrocar,
	total,
	aoLimpar,
	aoFechar,
	focoDeRetorno,
}: FolhaDeFiltrosProps) {
	const raiz = useRef<HTMLDivElement>(null)
	const cartao = useRef<HTMLDivElement>(null)
	const titulo = useRef<HTMLHeadingElement>(null)
	const ids = useIdsDoDialogo()
	const presente = useIsPresent()
	// numa ref: a função nasce a cada render, e o ouvinte do clique não precisa renascer junto
	const fechar = useRef(aoFechar)
	fechar.current = aoFechar

	// De layout e antes do `useFocoDoDialogo`: a soltura roda antes de o foco voltar ao botão, que estava inerte.
	// Inerte, o `focus()` falharia calado e o foco cairia no body. Saindo (a animação), o fundo já se solta.
	// A cada render, sem dependências: a escolha na folha faz a barra nascer com chips e "Limpar tudo" ao lado do
	// botão, e esses também ficam inertes (na story, a faixa dos chips nascia fora do `inert`).
	useLayoutEffect(() => {
		if (!presente || !raiz.current) return
		return prenderOFundo(raiz.current)
	})

	// O painel se mede pela caixa do botão (o `offsetParent`, que a animação de entrada não desloca): o lado, a altura
	// e o recuo viram `data-lado`, `--folha-max` e `--folha-recuo`, que só o CSS do desktop lê. A folha do celular é
	// fixa, sem `offsetParent`: lá a altura é a do CSS. O resize cobre cruzar 900 px. Aberto, o painel segue o botão a cada
	// quadro: o que aparece ou some acima da barra (na A02, o cartão de envios para você, na releitura de 5 s) move o botão
	// sem resize nem rolagem (a página está travada), e o painel medido ao abrir ficava para fora da janela. Só escreve
	// quando o retângulo do botão ou a janela mudam.
	useLayoutEffect(() => {
		const el = cartao.current
		if (!el) return
		let ultima = ''
		const medir = () => {
			const ancora = el.offsetParent
			if (!ancora) return
			const caixa = ancora.getBoundingClientRect()
			const chave = `${caixa.top}|${caixa.bottom}|${window.innerHeight}`
			if (chave === ultima) return
			ultima = chave
			const { lado, altura, recuo } = posicaoDoPainel(caixa, window.innerHeight)
			el.setAttribute('data-lado', lado)
			el.style.setProperty('--folha-max', `${altura}px`)
			el.style.setProperty('--folha-recuo', `${recuo}px`)
		}
		medir()
		let quadro = 0
		const acompanhar = () => {
			medir()
			quadro = window.requestAnimationFrame(acompanhar)
		}
		quadro = window.requestAnimationFrame(acompanhar)
		window.addEventListener('resize', medir)
		return () => {
			window.cancelAnimationFrame(quadro)
			window.removeEventListener('resize', medir)
		}
	}, [])

	// `click`, e não `pointerdown`: fechar no `pointerdown` tira o fundo do caminho, e o clique cairia na linha de trás
	useEffect(() => {
		const el = raiz.current
		if (!el) return
		const aoClicar = (evento: Event) => {
			if (oToqueFoiFora(cartao.current, evento.target)) fechar.current()
		}
		el.addEventListener('click', aoClicar)
		return () => el.removeEventListener('click', aoClicar)
	}, [])

	useFocoDoDialogo(cartao, { aoCancelar: aoFechar, focoInicial: titulo, focoDeRetorno })

	const limpar = (evento: MouseEvent<HTMLButtonElement>) => {
		// o "Limpar tudo" some com a releitura: o foco vai ao título da folha (respostas ao ts-logico de L-1)
		evento.currentTarget
			.closest('[role="dialog"]')
			?.querySelector<HTMLElement>('h2')
			?.focus({ preventScroll: true })
		aoLimpar?.()
	}

	return (
		<div ref={raiz} className="dwhub-folha-de-filtros-raiz">
			<FundoDoDialogo className="dwhub-folha-de-filtros-fundo">{null}</FundoDoDialogo>
			<CartaoDoDialogo
				ref={cartao}
				id={id}
				className="dwhub-folha-de-filtros"
				role="dialog"
				aria-modal="true"
				aria-labelledby={ids.titulo}
				data-slot="folha-de-filtros"
				// irmão do fundo, que já sai inerte: sem isto, nos 140 ms da saída o Tab cairia no ✕ e o clique numa opção
				// chamaria `aoTrocar` com o painel fechado
				inert={!presente || undefined}
			>
				<header className="dwhub-folha-de-filtros-cabecalho">
					<h2 id={ids.titulo} ref={titulo} tabIndex={-1}>
						Filtros
					</h2>
					{aoLimpar ? (
						<button type="button" className="dwhub-link" data-slot="limpar-tudo-da-folha" onClick={limpar}>
							Limpar tudo
						</button>
					) : null}
					<button
						type="button"
						className="dwhub-dialogo-fechar"
						data-slot="fechar-filtros"
						aria-label="Fechar os filtros"
						onClick={aoFechar}
					>
						<X size={20} aria-hidden />
					</button>
				</header>
				<div className="dwhub-folha-de-filtros-corpo">
					{dimensoes.map((dimensao, i) => {
						const Icone = dimensao.icone
						const escolhido = dimensao.escolhido ?? ''
						return (
							<fieldset
								// a chave da URL pode repetir em duas dimensões (L-1); o nome, não
								key={`${dimensao.chave}|${dimensao.nome}`}
								className="dwhub-folha-de-filtros-grupo"
								data-ligada={filtrosLigados([dimensao]).length > 0 || undefined}
							>
								<legend>
									<Icone size={16} aria-hidden />
									{dimensao.nome}
								</legend>
								<div className="dwhub-folha-de-filtros-opcoes">
									{opcoesDaDimensao(dimensao).map(opcao => (
										<label key={opcao.id} className="dwhub-opcao-de-filtro" data-slot="opcao-de-filtro">
											<input
												type="radio"
												name={`${id}-${i}`}
												value={opcao.id}
												checked={opcao.id === escolhido}
												onChange={() => aoTrocar({ [dimensao.chave]: opcao.id === '' ? null : opcao.id })}
											/>
											{opcao.rotulo}
										</label>
									))}
								</div>
							</fieldset>
						)
					})}
				</div>
				<footer className="dwhub-folha-de-filtros-rodape">
					<p className="dwhub-folha-de-filtros-aviso" aria-live="polite">
						{total?.erro ? 'Não foi possível contar' : null}
					</p>
					<Botao variante="primario" aoClicar={aoFechar}>
						{rotuloDoVer(total)}
					</Botao>
				</footer>
			</CartaoDoDialogo>
		</div>
	)
}
