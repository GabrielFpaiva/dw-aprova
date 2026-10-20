import { ErroDaApi } from '../api/erros'

export type AcaoDoErro = { tipo: 'tentar' | 'entrar' | 'explorar'; rotulo: string }

const ENTRAR: AcaoDoErro = { tipo: 'entrar', rotulo: 'Entrar de novo' }
const EXPLORAR: AcaoDoErro = { tipo: 'explorar', rotulo: 'Ver outros imóveis' }
const TENTAR: AcaoDoErro = { tipo: 'tentar', rotulo: 'Tentar de novo' }

/** Erro que se repete não ganha "Tentar de novo": repetir daria o mesmo 404 (revisar-pr §4, M7 da revisão do plano). */
const ACAO_POR_CODIGO: Record<string, AcaoDoErro> = {
	JORNADA_NAO_ENCONTRADA: ENTRAR,
	SESSAO_INVALIDA: ENTRAR,
	// o texto do código manda entrar de novo; repetir a leitura daria o mesmo 404 (review da #302)
	CLIENTE_NAO_ENCONTRADO: ENTRAR,
	EMPREENDIMENTO_NAO_ENCONTRADO: EXPLORAR,
	EMPREENDIMENTO_INDISPONIVEL: EXPLORAR,
	UNIDADE_INDISPONIVEL: EXPLORAR,
}

export function acaoDoErro(erro: unknown): AcaoDoErro {
	return erro instanceof ErroDaApi ? (ACAO_POR_CODIGO[erro.codigo] ?? TENTAR) : TENTAR
}
