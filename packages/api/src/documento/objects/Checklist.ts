import type { Documento } from '@documento/entities'
import type { TipoDocumento } from '@documento/enums'
import type { Exigencia } from './Exigencias'

export interface ItemDoChecklist {
	tipo: TipoDocumento
	documento: Documento | null
}

/**
 * O checklist de uma leva da B09: uma linha por vaga exigida (dois contracheques são duas linhas),
 * com o documento vivo daquele tipo, ou nulo quando ainda não chegou.
 *
 * **A ausência de arquivo não é um estado do documento, é a ausência da linha.** Por isso a
 * função recebe as exigências e os documentos do cliente, e não uma tabela para consultar:
 * "Aguardando envio do cliente" é o que sobra quando a vaga não tem documento vivo, calculado aqui,
 * na leitura — nunca gravado.
 *
 * Documento devolvido não é vivo, mas a **devolução em aberto** (`abertas`, de `devolucoesEmAberto`:
 * a que nenhum reenvio fechou) ocupa a vaga que os vivos deixaram vazia: é ela que diz ao corretor
 * o que corrigir e por quê. Sem isso, a vaga voltava a "aguardando envio do cliente" e o motivo
 * sumia (anexo B da supertask de 29/09, item 4). Devolução já fechada não aparece. Os documentos
 * chegam do mais recente para o mais antigo, e os mais recentes ocupam as vagas.
 *
 * Com negociação ativa, a vaga aceita o mesmo que a sinalização conta (`oQueFalta`): documento desta
 * negociação ou do onboarding. O de negociação anterior não fica verde numa leva que a sinalização
 * recusaria. Sem negociação ativa, vale qualquer vivo do cliente.
 */
export function montarChecklist(
	exigidas: readonly Exigencia[],
	documentos: Documento[],
	negociacaoId: string | null,
	abertas: ReadonlySet<string> = new Set(),
): ItemDoChecklist[] {
	const vivosPorTipo = new Map<TipoDocumento, Documento[]>()
	for (const documento of documentos) {
		if (!documento.estaVivo || !contaNaLeva(documento, negociacaoId)) continue
		vivosPorTipo.set(documento.tipo, [...(vivosPorTipo.get(documento.tipo) ?? []), documento])
	}
	for (const documento of documentos) {
		if (!abertas.has(documento.id.value) || !contaNaLeva(documento, negociacaoId)) continue
		vivosPorTipo.set(documento.tipo, [...(vivosPorTipo.get(documento.tipo) ?? []), documento])
	}

	return exigidas.flatMap(({ tipo, quantidade }) =>
		Array.from({ length: quantidade }, (_, i) => ({ tipo, documento: vivosPorTipo.get(tipo)?.[i] ?? null })),
	)
}

const contaNaLeva = (documento: Documento, negociacaoId: string | null) =>
	negociacaoId === null || documento.negociacaoId === null || documento.negociacaoId.value === negociacaoId

/**
 * Os documentos vivos que não ocupam vaga nenhuma: tipo que a regra não pede a este cliente
 * (carteira de trabalho, IR, ou o contracheque de quem trocou a renda para informal), o excedente de
 * um tipo pedido e o de negociação anterior. Não somem: o arquivo está no storage e alguém o anexou.
 * Um item por documento, na ordem em que chegam.
 */
export function foraDasVagas(vagas: readonly ItemDoChecklist[], documentos: Documento[]): ItemDoChecklist[] {
	const ocupados = new Set(vagas.flatMap(v => (v.documento ? [v.documento.id.value] : [])))
	return documentos
		.filter(d => d.estaVivo && !ocupados.has(d.id.value))
		.map(d => ({ tipo: d.tipo, documento: d }))
}
