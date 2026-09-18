import type { Documento } from '@documento/entities'
import type { TipoDocumento } from '@documento/enums'

export interface ItemDoChecklist {
	tipo: TipoDocumento
	documento: Documento | null
}

/**
 * O checklist da B09: uma linha por tipo exigido, com o documento vivo daquele tipo, ou
 * nulo quando ainda não chegou.
 *
 * **A ausência de arquivo não é um estado do documento, é a ausência da linha.** Por isso a
 * função recebe a lista de exigidos e os documentos do cliente, e não uma tabela para
 * consultar: "Aguardando envio do cliente" é o que sobra quando o tipo exigido não tem
 * documento vivo correspondente, calculado aqui, na leitura — nunca gravado.
 *
 * Documento devolvido não ocupa a vaga: `estaVivo` já exclui `DEVOLVIDO`, então o tipo volta
 * a aparecer como aguardando, mesmo com uma tentativa anterior na tabela.
 *
 * Um documento de tipo fora da lista de exigidos não some — a lista de 9 é provisória e pode
 * encolher, mas o arquivo já está no storage e alguém o anexou. Esses aparecem no fim, na
 * ordem em que chegam nos documentos recebidos.
 */
export function montarChecklist(
	exigidos: readonly TipoDocumento[],
	documentos: Documento[],
): ItemDoChecklist[] {
	const vivoPorTipo = new Map<TipoDocumento, Documento>()
	for (const documento of documentos) {
		if (documento.estaVivo && !vivoPorTipo.has(documento.tipo)) vivoPorTipo.set(documento.tipo, documento)
	}

	const tiposExigidos = new Set(exigidos)
	const itens: ItemDoChecklist[] = exigidos.map(tipo => ({ tipo, documento: vivoPorTipo.get(tipo) ?? null }))

	for (const [tipo, documento] of vivoPorTipo) {
		if (!tiposExigidos.has(tipo)) itens.push({ tipo, documento })
	}

	return itens
}
