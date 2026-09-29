import { ErroDaApi } from './api'

/**
 * A corrida que a B12 conta. A API não diz quem ganhou — `UNIDADE_INDISPONIVEL` e
 * `UNIDADE_JA_EM_NEGOCIACAO` são a mesma notícia para quem perdeu.
 */
export function ehCorridaPelaUnidade(erro: unknown): boolean {
	return (
		erro instanceof ErroDaApi &&
		(erro.codigo === 'UNIDADE_INDISPONIVEL' || erro.codigo === 'UNIDADE_JA_EM_NEGOCIACAO')
	)
}

const GENERICA = 'Não foi possível iniciar a negociação. Tente de novo.'

/**
 * O texto de cada recusa do `POST /negociacoes` que não é a corrida (anexo B, item 2): antes, o
 * `throw` sumia calado e o botão só voltava a "Confirmar bloqueio".
 */
export function mensagemDaNovaNegociacao(erro: unknown, cliente: string): string {
	if (!(erro instanceof ErroDaApi)) return GENERICA
	const nome = cliente.split(' ')[0] || 'cliente'
	if (erro.status === 401) return 'Sua sessão expirou. Entre de novo para continuar.'
	switch (erro.codigo) {
		case 'INTERESSE_NAO_ESTA_PRONTO':
			return `${nome} ainda não escolheu essa unidade. Registre a escolha em Interesses antes de iniciar.`
		case 'CLIENTE_JA_NEGOCIA':
			return `${nome} já tem uma negociação aberta. Continue por ela, na página do cliente.`
		case 'CREDITO_NAO_LIBERADO':
			return `O crédito de ${nome} ainda não foi liberado. A negociação abre depois da liberação.`
		case 'INTERESSE_NAO_ENCONTRADO':
			return 'Esse interesse não está mais ativo. Atualize a página.'
		default:
			return GENERICA
	}
}
