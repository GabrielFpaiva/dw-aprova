import type { Documento } from '@documento/entities'
import { EXIGIDOS_NA_SINALIZACAO, SituacaoDocumento, type TipoDocumento } from '@documento/enums'

/**
 * "Anexado" é o arquivo que chegou e ninguém recusou. `ENVIANDO` ainda não chegou; `DEVOLVIDO` e
 * `ABANDONADO` não ocupam a vaga do tipo.
 */
const CHEGOU: ReadonlySet<SituacaoDocumento> = new Set([
	SituacaoDocumento.AGUARDANDO_REVISAO,
	SituacaoDocumento.APROVADO,
])

/**
 * Os tipos obrigatórios que ainda faltam para a sinalização "documentação anexada".
 *
 * Contam os documentos da própria negociação e os do onboarding (`negociacaoId` nulo), que são
 * do mesmo cliente e chegaram antes de existir negociação. Documento de negociação anterior do
 * cliente não conta: a leva é desta venda.
 *
 * Recebe os documentos do cliente, e não um repositório, pelo mesmo motivo de `montarChecklist`:
 * a regra é leitura pura, e o teste não precisa de banco.
 */
export function documentacaoQueFalta(
	documentos: readonly Documento[],
	negociacaoId: string,
): TipoDocumento[] {
	const anexados = new Set(
		documentos
			.filter(
				d => CHEGOU.has(d.situacao) && (d.negociacaoId === null || d.negociacaoId.value === negociacaoId),
			)
			.map(d => d.tipo),
	)
	return EXIGIDOS_NA_SINALIZACAO.filter(tipo => !anexados.has(tipo))
}
