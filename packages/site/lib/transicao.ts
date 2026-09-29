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

/** Como a rota nova entra: deslizando num sentido, ou só esmaecendo quando não há eixo. */
export type Entrada = Sentido | 'esmaece'

/**
 * A entrada anotada para a próxima rota que montar.
 *
 * O clique acontece na página que sai e a animação na que entra, que ainda não existe na hora
 * do clique: a anotação é o recado de uma para a outra. Fica fora do React de propósito — não
 * pede nova pintura, e a rota nova a lê na montagem, antes da primeira pintura.
 *
 * Começa vazia, e vazia quer dizer "não anima": é o caso da primeira carga da página.
 */
let pendente: Entrada | null = null

/** Chamado no clique de um link interno, antes de o `Link` navegar. */
export function anotarTroca(de: string, para: string): void {
	if (de === para) return
	pendente = sentidoEntre(de, para) ?? 'esmaece'
}

/** Voltar e avançar do navegador não passam pela barra, e não têm eixo. */
export function anotarVoltaDoNavegador(): void {
	pendente = 'esmaece'
}

/** Lê e esvazia: a entrada vale para uma rota só. */
export function tomarEntrada(): Entrada | null {
	const entrada = pendente
	pendente = null
	return entrada
}
