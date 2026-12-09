/**
 * Como uma tela dá lugar à outra (task 111), pela View Transitions API do navegador: o roteador passa o tipo, e o
 * `estilos.css` anima cada um. `aba` é a troca entre as abas da barra de baixo (as telas trocam no lugar, e a barra
 * fica); `avancar` empilha (a tela nova entra pela direita); `voltar` desempilha (a tela de cima sai pela direita).
 */
export type TipoDeTransicao = 'avancar' | 'voltar' | 'aba'

/** As telas da barra de baixo (`BarraDeBaixo`): trocar entre elas não empilha, troca. */
const CAMINHOS_DAS_ABAS: ReadonlySet<string> = new Set(['/explorar', '/minha-compra', '/duda', '/perfil'])

interface PontoDoHistorico {
	caminho: string
	/** A posição no histórico (`__TSR_index`): maior é para frente; o mesmo é a troca sem empilhar (replace). */
	indice: number
	/** Retornos que substituem a entrada ainda precisam sair pela direita. */
	direcao?: TipoDeTransicao
}

/**
 * Sem animação na primeira tela, quando só a busca muda e com o movimento reduzido do aparelho. A troca sem empilhar
 * fora das abas (o passo encerrado que sai com `replace`) avança: é o fluxo andando.
 */
export function tipoDaTransicao({
	de,
	para,
	movimentoReduzido,
}: {
	de?: PontoDoHistorico
	para: PontoDoHistorico
	movimentoReduzido: boolean
}): TipoDeTransicao | null {
	if (movimentoReduzido || !de || de.caminho === para.caminho) return null
	if (CAMINHOS_DAS_ABAS.has(de.caminho) && CAMINHOS_DAS_ABAS.has(para.caminho)) return 'aba'
	if (para.direcao) return para.direcao
	return para.indice < de.indice ? 'voltar' : 'avancar'
}

interface LocalDoRoteador {
	pathname: string
	state: { __TSR_index?: number; transicao?: TipoDeTransicao }
}

/**
 * A função `types` do `defaultViewTransition`: o roteador a chama a cada navegação, e `false` navega sem animar. O
 * movimento reduzido é perguntado na hora, e não na montagem: a pessoa pode trocar a preferência com o app aberto.
 */
export function tiposParaORoteador(movimentoReduzido: () => boolean) {
	return ({ fromLocation, toLocation }: { fromLocation?: LocalDoRoteador; toLocation: LocalDoRoteador }) => {
		const ponto = (local: LocalDoRoteador): PontoDoHistorico => ({
			caminho: local.pathname,
			indice: local.state.__TSR_index ?? 0,
			direcao: local.state.transicao,
		})
		const tipo = tipoDaTransicao({
			de: fromLocation && ponto(fromLocation),
			para: ponto(toLocation),
			movimentoReduzido: movimentoReduzido(),
		})
		return tipo ? [tipo] : false
	}
}

/** TanStack não observa as promises do ViewTransition; assentá-las evita unhandledrejection em trocas rápidas. */
export function instalarTransicaoSegura(documento: Document) {
	if (!('startViewTransition' in documento)) return
	const iniciar = documento.startViewTransition.bind(documento)
	documento.startViewTransition = callback => {
		const transicao = iniciar(callback)
		void transicao.ready.catch(() => undefined)
		void transicao.updateCallbackDone.catch(() => undefined)
		void transicao.finished.catch(() => undefined)
		return transicao
	}
}
