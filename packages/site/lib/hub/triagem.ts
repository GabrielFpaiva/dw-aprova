import { ErroDaApi } from './api'
import { textoGeralDaAcao } from './falhas'

/**
 * A triagem do lead (task 62, decisão 5 da supertask de 29/09): o que o Gerente, ou o correspondente a
 * quem ele a delegou, apurou do nome da pessoa. A lista é a do `TriagemDoLead` da API, na mesma ordem
 * (`triagem.test.ts` compara); `OUTRO` exige a descrição.
 *
 * Os nomes são os da reunião de 08/10 (task 94): "Nada consta", "Com restrição" e "Pendente" no lugar de
 * "Nome limpo", "Nome sujo" e "Nome limpável". Os valores do enum na API ficam.
 */
export const TRIAGENS = [
	{ valor: 'NOME_LIMPO', rotulo: 'Nada consta', tom: 'green' },
	{ valor: 'NOME_SUJO', rotulo: 'Com restrição', tom: 'danger' },
	{ valor: 'NOME_LIMPAVEL', rotulo: 'Pendente', tom: 'warn' },
	{ valor: 'CARTA_COM_OUTRO_CORRESPONDENTE', rotulo: 'Carta com outro correspondente', tom: 'warn' },
	{ valor: 'OUTRO', rotulo: 'Outro', tom: 'neutro' },
] as const

export type TriagemDoLead = (typeof TRIAGENS)[number]['valor']
export type TomDaTriagem = (typeof TRIAGENS)[number]['tom']

/** O `max(500)` da descrição na API (e da coluna). */
export const DESCRICAO_MAXIMA = 500

/**
 * O rótulo da triagem gravada. Um valor que o site ainda não conhece (a API subiu com um novo antes da
 * Vercel) sai lido, em vez de quebrar a tela.
 */
export function rotuloDaTriagem(triagem: string | null | undefined): string | null {
	if (!triagem) return null
	return TRIAGENS.find(t => t.valor === triagem)?.rotulo ?? triagem.toLowerCase().replace(/_/g, ' ')
}

/** O tom do selo; o desconhecido fica neutro. */
export function tomDaTriagem(triagem: string): TomDaTriagem {
	return TRIAGENS.find(t => t.valor === triagem)?.tom ?? 'neutro'
}

/**
 * A triagem que fecha o assunto: o "Triar" some da A02 depois dela (alterações de 06/10), como na API
 * (`triagemEncerrada`). "Pendente" e "Outro" ficam abertas; o valor desconhecido também.
 */
export function triagemEncerrada(triagem: string): boolean {
	return triagem === 'NOME_LIMPO' || triagem === 'NOME_SUJO' || triagem === 'CARTA_COM_OUTRO_CORRESPONDENTE'
}

/**
 * O "Salvar triagem" só habilita com a escolha, e com a descrição no `OUTRO`, dentro do limite da API.
 * O limite é do texto aparado, que é o que vai à API; o campo não corta (`maxLength` cortaria o colado
 * com espaço em volta antes de aparar).
 */
export function triagemCompleta(v: { triagem: string; descricao: string }): boolean {
	if (!v.triagem) return false
	const descricao = v.descricao.trim()
	if (descricao.length > DESCRICAO_MAXIMA) return false
	return v.triagem !== 'OUTRO' || descricao !== ''
}

/** `PUT /leads/:id/triagem`. */
export const caminhoDaTriagem = (leadId: string) => `/leads/${leadId}/triagem`
/** `PUT` (delegar) e `DELETE` (retomar) de `/leads/:id/triagem/delegacao`. */
export const caminhoDaDelegacao = (leadId: string) => `/leads/${leadId}/triagem/delegacao`

const GENERICA = 'Não foi possível concluir. Tente de novo.'

/**
 * O que a A02 e a C01 dizem quando a API recusa. As três últimas são da tela velha (outra aba triou, o
 * Gerente retomou, o lead saiu da fila): a tela relê a lista e diz o que houve sobre ela.
 */
export function mensagemDoErroDaTriagem(erro: unknown): string {
	// 401, 403 e a falha depois do commit antes do mapa: quem chama direto não passa pelo `useAcao` (task 48)
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	if (!(erro instanceof ErroDaApi)) return GENERICA
	switch (erro.codigo) {
		case 'DESCRICAO_OBRIGATORIA':
			return 'Descreva a triagem quando escolher "Outro".'
		case 'CORRESPONDENTE_INVALIDO':
			return 'Este correspondente não está mais ativo. Escolha outro.'
		case 'TRIAGEM_NAO_DELEGADA':
			return 'A triagem já não estava delegada. A lista foi atualizada.'
		case 'LEAD_NAO_ENCONTRADO':
			return 'Este lead não está mais disponível para triar. A lista foi atualizada.'
		case 'LEAD_FORA_DA_FILA':
			return 'Este lead saiu da fila (encerrado ou em negociação). A lista foi atualizada.'
		default:
			return GENERICA
	}
}

/** A recusa que diz que a linha estava velha: a tela relê a lista. */
export function linhaVelha(erro: unknown): boolean {
	return (
		erro instanceof ErroDaApi &&
		(erro.codigo === 'TRIAGEM_NAO_DELEGADA' ||
			erro.codigo === 'LEAD_NAO_ENCONTRADO' ||
			erro.codigo === 'LEAD_FORA_DA_FILA')
	)
}
