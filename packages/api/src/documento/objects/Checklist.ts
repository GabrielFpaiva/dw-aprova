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
 * Documento devolvido não ocupa a vaga: `estaVivo` já exclui `DEVOLVIDO`, então a vaga volta a
 * aparecer como aguardando, mesmo com uma tentativa anterior na tabela. Os vivos chegam do mais
 * recente para o mais antigo, e os mais recentes ocupam as vagas.
 */
export function montarChecklist(exigidas: readonly Exigencia[], documentos: Documento[]): ItemDoChecklist[] {
	const vivosPorTipo = new Map<TipoDocumento, Documento[]>()
	for (const documento of documentos) {
		if (!documento.estaVivo) continue
		vivosPorTipo.set(documento.tipo, [...(vivosPorTipo.get(documento.tipo) ?? []), documento])
	}

	return exigidas.flatMap(({ tipo, quantidade }) =>
		Array.from({ length: quantidade }, (_, i) => ({ tipo, documento: vivosPorTipo.get(tipo)?.[i] ?? null })),
	)
}

/**
 * Os documentos vivos de tipo que a regra não pede para este cliente: carteira de trabalho, IR e
 * comprovante de renda genérico, ou o contracheque de quem trocou a renda para informal. Não somem:
 * o arquivo está no storage e alguém o anexou. Um item por documento, na ordem em que chegam.
 */
export function foraDaChecklist(exigidas: readonly Exigencia[], documentos: Documento[]): ItemDoChecklist[] {
	const pedidos = new Set(exigidas.map(e => e.tipo))
	return documentos.filter(d => d.estaVivo && !pedidos.has(d.tipo)).map(d => ({ tipo: d.tipo, documento: d }))
}
