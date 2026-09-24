import { SituacaoDocumento } from '@documento/enums'

/** O mínimo de um documento para parear devolução e reenvio. */
export interface DocumentoNaLinhaDoTempo {
	id: string
	clienteId: string
	tipo: string
	/** Com negociação, é anexo do corretor — o único caminho de reenvio (`IniciarAnexo`). */
	comNegociacao: boolean
	situacao: SituacaoDocumento
	/** Quando a linha nasceu (`created_at`); no Mock, a ordem de inserção. */
	criadoEm: number
}

/**
 * O que conta como reenvio: o arquivo novo chegou à revisão, ou além dela. Upload começado e não
 * confirmado (`ENVIANDO`), ou abandonado, não corrige nada.
 */
const REENVIO: ReadonlySet<SituacaoDocumento> = new Set([
	SituacaoDocumento.AGUARDANDO_REVISAO,
	SituacaoDocumento.APROVADO,
	SituacaoDocumento.DEVOLVIDO,
])

/**
 * Os ids das devoluções ainda **em aberto** — a correção pedida que o corretor não reanexou.
 *
 * Pareamento um a um, por cliente e tipo, em ordem de `(criadoEm, id)`: cada reenvio fecha a
 * devolução mais antiga ainda aberta criada antes dele. Reenvio é documento **com negociação**: o
 * do onboarding nunca conta, porque o onboarding pede quatro contracheques do mesmo tipo
 * (`QUANTIDADE_NO_ONBOARDING`) — sem essa regra, devolvido o primeiro, os outros três o fechariam
 * na hora. E um reenvio fecha uma devolução só: duas devoluções pedem dois reenvios.
 *
 * Compara cliente e tipo, e não o par com a negociação, porque a devolução do onboarding volta
 * anexada na negociação. Um reenvio que é devolvido de novo fecha a anterior e abre a sua.
 *
 * Função pura, para o repositório (Drizzle e Mock) e as leituras do Hub darem o mesmo resultado.
 */
export function devolucoesEmAberto(documentos: readonly DocumentoNaLinhaDoTempo[]): Set<string> {
	const porPar = new Map<string, DocumentoNaLinhaDoTempo[]>()
	for (const documento of documentos) {
		const par = `${documento.clienteId}|${documento.tipo}`
		porPar.set(par, [...(porPar.get(par) ?? []), documento])
	}

	const abertas = new Set<string>()
	for (const linha of porPar.values()) {
		const ordenada = [...linha].sort(
			(a, b) => a.criadoEm - b.criadoEm || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
		)
		const fila: string[] = []
		for (const documento of ordenada) {
			if (documento.comNegociacao && REENVIO.has(documento.situacao)) fila.shift()
			if (documento.situacao === SituacaoDocumento.DEVOLVIDO) fila.push(documento.id)
		}
		for (const id of fila) abertas.add(id)
	}
	return abertas
}
