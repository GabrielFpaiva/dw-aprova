import { ErroDaApi, mensagemDoErro } from '../api/erros'
import type { RespostaDaIdentificacao } from '../api/tipos'

/** A `situacao` da identificação decide a tela seguinte (spec, "Fluxo", item 2). */
export function destinoDaIdentificacao(r: RespostaDaIdentificacao): '/codigo' | '/email' | '/fale-com-a-dw' {
	if (r.situacao === 'CODIGO_ENVIADO') return '/codigo'
	if (r.situacao === 'INFORME_CONTATO') return '/email'
	return '/fale-com-a-dw'
}

export type ReacaoAoErro = { tipo: 'termos' } | { tipo: 'venceu' } | { tipo: 'mensagem'; mensagem: string }

/**
 * O que as telas da entrada fazem com um erro (spec, tabela "Erros"): os termos que mudaram voltam à 03 (o CPF e,
 * desde a review da #272, o código); o desafio vencido ou inválido volta ao CPF; o resto fica na tela com a mensagem.
 */
export function reacaoAoErroDaEntrada(erro: unknown): ReacaoAoErro {
	if (erro instanceof ErroDaApi && erro.codigo === 'TERMOS_DESATUALIZADOS') return { tipo: 'termos' }
	if (erro instanceof ErroDaApi && (erro.codigo === 'DESAFIO_EXPIRADO' || erro.codigo === 'DESAFIO_INVALIDO'))
		return { tipo: 'venceu' }
	return { tipo: 'mensagem', mensagem: mensagemDoErro(erro) }
}
