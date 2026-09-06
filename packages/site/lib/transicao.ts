import { NAVEGACAO } from '@/lib/conteudo'

/** Para onde a tela desliza: `avanca` empurra para a esquerda, `volta` para a direita. */
export type Sentido = 'avanca' | 'volta'

/**
 * O sentido da troca sai da ordem da navegação, não do histórico.
 *
 * A barra lista as rotas numa ordem que é a da leitura do site (Início, Como funciona,
 * Colaboradores, Dúvidas), e é ela que dá o eixo: ir para um item mais adiante avança, ir
 * para um item anterior volta. Usar o histórico daria o contrário do esperado no caso mais
 * comum — quem chega em Dúvidas e clica em Início estaria "avançando".
 *
 * Devolve `null` quando não há eixo: rota fora da lista, ou a rota atual.
 */
export function sentidoEntre(de: string, para: string): Sentido | null {
	const daqui = NAVEGACAO.findIndex(item => item.href === de)
	const ate = NAVEGACAO.findIndex(item => item.href === para)
	if (daqui === -1 || ate === -1 || daqui === ate) return null
	return ate > daqui ? 'avanca' : 'volta'
}
