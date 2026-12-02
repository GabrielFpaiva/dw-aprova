import type { CSSProperties, MouseEvent, ReactNode } from 'react'
import { espaco } from '@/lib/hub/escala'
import { navegar } from '@/lib/hub/navegacao'
import { rotuloDoCartao } from '@/lib/hub/rotuloDoCartao'

export interface Coluna {
	rotulo: string
	/** Largura fixa do pen; sem ela a coluna ocupa o que sobra (fill_container). */
	largura?: number
	alinhar?: 'right'
	/** A coluna do nome: texto primário em negrito. */
	destaque?: boolean
	/** A coluna dos botões da linha: no celular ela fecha o cartão, sem rótulo (task 91). */
	acoes?: boolean
	/** A coluna da caixa de seleção em lote (A02): no celular ela vai para o canto do cartão. */
	selecao?: boolean
	/**
	 * O que a coluna é na linha com hierarquia (125-B, D-8): `titulo` (o nome forte, com a 2ª linha num
	 * `[data-slot="segunda-linha"]`), `estado` (o selo), `contexto` (o que situa: corretor, motivo),
	 * `acao` (um botão e o ⋯ da `MenuDaLinha`) e `numero` (espera ou data, alinhada à direita). Vai em
	 * `data-papel` no cabeçalho e nas células. Opt-in: sem ele, a coluna é a de antes, atributo por atributo.
	 */
	papel?: 'titulo' | 'estado' | 'contexto' | 'acao' | 'numero'
}

export interface LinhaDaTabela {
	id: string
	celulas: ReactNode[]
	/**
	 * O registro que a linha abre. Com ele, clicar em qualquer ponto vazio da linha navega; sem ele,
	 * a linha não é alvo de clique e não ganha cursor nem hover.
	 *
	 * Tem que ser o mesmo destino de um `<a>` dentro da linha (o nome, em geral): é o link que dá o
	 * Tab, o Enter e o "abrir em nova aba". A linha não vira alvo de foco, para não duplicar o dele.
	 */
	href?: string
	/** A linha pede atenção (o lead vencendo o prazo da A02, L-4): `data-urgente`, a faixa `--danger` na borda. */
	urgente?: boolean
}

export interface TabelaProps {
	colunas: Coluna[]
	linhas: LinhaDaTabela[]
	/** Padding vertical da linha, como está no nó: 13 (A02), 12 (A03) ou 10 (A11). */
	respiro?: 10 | 12 | 13
	/**
	 * A frase de quando não há linha nenhuma ("Nenhum cliente na sua carteira ainda."). Sem ela, a
	 * tabela vazia era só o cabeçalho, e parecia que a tela não tinha terminado de carregar (anexo B,
	 * item 45).
	 */
	vazio?: string
}

/**
 * O que já tem ação própria dentro da linha: o clique é dele, não da linha. O `[role="menu"]` é o
 * contêiner do menu ⋯ (`MenuDaLinha`): o clique no respiro entre dois itens não é da linha (125-B, C-14).
 */
const CONTROLE = 'a, button, input, select, textarea, label, [role="button"], [role="menu"]'

/** O que um clique na linha clicável faz. Separado do handler para o teste não precisar de DOM. */
export function efeitoDoClique(
	evento: {
		target: { closest(seletor: string): unknown }
		defaultPrevented: boolean
		ctrlKey: boolean
		metaKey: boolean
		shiftKey: boolean
		/** 0 é o clique principal; 1, o do meio (chega pelo `auxclick`). Sem ele, conta como 0. */
		button?: number
	},
	textoSelecionado = '',
): 'nada' | 'abrir' | 'abrir-em-nova-aba' {
	if (evento.defaultPrevented || evento.target.closest(CONTROLE)) return 'nada'
	const botao = evento.button ?? 0
	if (botao === 1) return 'abrir-em-nova-aba'
	if (botao !== 0) return 'nada'
	// quem arrastou para copiar um CPF não quer sair da tela
	if (textoSelecionado) return 'nada'
	return evento.ctrlKey || evento.metaKey || evento.shiftKey ? 'abrir-em-nova-aba' : 'abrir'
}

/**
 * O clique principal troca de tela pelo router (`navegar`), sem recarregar a página; o do meio e o
 * Ctrl/Cmd+clique abrem a aba nova, como fariam num link.
 */
function aoClicarNaLinha(href: string) {
	return (evento: MouseEvent<HTMLTableRowElement>) => {
		const { defaultPrevented, ctrlKey, metaKey, shiftKey, button } = evento
		const efeito = efeitoDoClique(
			{ target: evento.target as Element, defaultPrevented, ctrlKey, metaKey, shiftKey, button },
			window.getSelection()?.toString(),
		)
		if (efeito === 'abrir') navegar(href)
		else if (efeito === 'abrir-em-nova-aba') window.open(href, '_blank', 'noopener')
	}
}

/**
 * A largura do pen vai numa variável (`--coluna-largura`), e não num `width` no `style`: abaixo de
 * 900 px a linha vira cartão (task 91) e a célula ocupa a largura dele, coisa que um estilo fixo na
 * célula não deixaria o CSS desfazer. No desktop a regra do `catalogo.css` aplica a mesma largura.
 */
function atributosDaColuna(coluna: Coluna) {
	return {
		style:
			coluna.largura === undefined
				? undefined
				: ({ '--coluna-largura': `${coluna.largura}px` } as CSSProperties),
		'data-largura': coluna.largura === undefined ? undefined : true,
		'data-alinhar': coluna.alinhar,
		'data-papel': coluna.papel,
	}
}

/**
 * O título do cartão no celular: a coluna de `papel: 'titulo'` (125-C), a coluna em destaque (o nome) ou,
 * sem elas, a primeira coluna com rótulo que não é a caixa de seleção nem a das ações.
 */
function indiceDoTitulo(colunas: Coluna[]): number {
	const doPapel = colunas.findIndex(coluna => coluna.papel === 'titulo')
	if (doPapel !== -1) return doPapel
	const destaque = colunas.findIndex(coluna => coluna.destaque)
	if (destaque !== -1) return destaque
	return colunas.findIndex(coluna => coluna.rotulo !== '' && !coluna.selecao && !coluna.acoes)
}

/**
 * Tabela do Hub: faixa de colunas em $bg e linhas com divisória (A02 · Corpo, KWGJ8). Abaixo de 900 px
 * cada linha vira um cartão empilhado (task 91, reunião de 08/10): o cabeçalho sai da vista, com o título
 * em cima e as ações embaixo. Na tabela sem papéis cada célula mostra o próprio rótulo (`data-rotulo`); na
 * que declara `papel` em alguma coluna (`data-com-papeis`, 125-C) não há rótulo, e a célula vazia sai do cartão.
 */
export function Tabela({ colunas, linhas, respiro = 13, vazio }: TabelaProps) {
	const titulo = indiceDoTitulo(colunas)
	// 125-C: o cartão do celular pelos papéis é de quem declara algum; as outras ficam no cartão de rótulo e valor
	const comPapeis = colunas.some(coluna => coluna.papel !== undefined)
	return (
		<table
			className="dwhub-tabela"
			data-com-papeis={comPapeis ? '' : undefined}
			style={{ '--tabela-respiro': espaco(respiro) } as CSSProperties}
		>
			<thead>
				<tr className="dwhub-tabela-colunas">
					{colunas.map(coluna => (
						<th key={coluna.rotulo} {...atributosDaColuna(coluna)}>
							{coluna.rotulo}
						</th>
					))}
				</tr>
			</thead>
			<tbody>
				{linhas.length === 0 && vazio ? (
					<tr>
						{/* o `<p>`, e não a classe na célula: `.dwhub-tabela td` zera o padding da célula */}
						<td colSpan={colunas.length}>
							<p className="dwhub-vazio">{vazio}</p>
						</td>
					</tr>
				) : null}
				{linhas.map(linha => (
					<tr
						key={linha.id}
						className="dwhub-tabela-linha"
						data-clicavel={linha.href ? '' : undefined}
						data-urgente={linha.urgente ? '' : undefined}
						onClick={linha.href ? aoClicarNaLinha(linha.href) : undefined}
						onAuxClick={linha.href ? aoClicarNaLinha(linha.href) : undefined}
					>
						{linha.celulas.map((celula, i) => {
							const coluna = colunas[i] as Coluna
							return (
								<td
									key={coluna.rotulo}
									{...atributosDaColuna(coluna)}
									data-destaque={coluna.destaque || undefined}
									data-rotulo={
										coluna.rotulo === ''
											? undefined
											: comPapeis
												? coluna.rotulo
												: rotuloDoCartao(coluna.rotulo)
									}
									data-titulo={i === titulo || undefined}
									data-acoes={coluna.acoes || coluna.papel === 'acao' || undefined}
									data-marcador={coluna.selecao || undefined}
								>
									{celula}
								</td>
							)
						})}
					</tr>
				))}
			</tbody>
		</table>
	)
}
