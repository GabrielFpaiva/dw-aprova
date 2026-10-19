import type { EstadoCivil, TipoRenda } from '@cliente/enums'
import type { Documento } from '@documento/entities'
import { SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { aceitaAnexo, type Exigencia, exigencias, type Leva } from './Exigencias'

/**
 * O que o checklist lê de um documento. A entidade serve, e a leitura do Hub monta o mesmo formato
 * das linhas do banco: a contagem da aba Documentos sai destas funções, não de outro critério.
 */
export interface DocumentoDoChecklist {
	id: { value: string }
	tipo: TipoDocumento
	negociacaoId: { value: string } | null
	estaVivo: boolean
}

export interface ItemDoChecklist<D extends DocumentoDoChecklist = Documento> {
	tipo: TipoDocumento
	documento: D | null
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
export function montarChecklist<D extends DocumentoDoChecklist>(
	exigidas: readonly Exigencia[],
	documentos: readonly D[],
	negociacaoId: string | null,
	abertas: ReadonlySet<string> = new Set(),
): ItemDoChecklist<D>[] {
	const vivosPorTipo = new Map<TipoDocumento, D[]>()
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

const contaNaLeva = (documento: DocumentoDoChecklist, negociacaoId: string | null) =>
	negociacaoId === null || documento.negociacaoId === null || documento.negociacaoId.value === negociacaoId

/**
 * Os documentos vivos que não ocupam vaga nenhuma: tipo que a regra não pede a este cliente
 * (carteira de trabalho, IR, ou o contracheque de quem trocou a renda para informal), o excedente de
 * um tipo pedido e o de negociação anterior. Não somem: o arquivo está no storage e alguém o anexou.
 * Um item por documento, na ordem em que chegam.
 *
 * Também a **devolução em aberto de um tipo sem vaga neste checklist** que o anexo aceita: a carteira
 * de trabalho, o FGTS de quem não tem carteira assinada, a certidão que não é a do estado civil (task
 * 105). É a única linha que diz ao corretor o que corrigir, e a tarefa da fila do dia leva a ela
 * (review do Codex na #174, quando o FGTS era opcional). IR e comprovante de renda genérico, não: o
 * anexo os recusa, e a linha "Corrigir" não teria como ser corrigida (revisão independente da #174). A
 * de um tipo que tem vaga, não: quem a mostra é a vaga, e a que não coube nela (as vagas já cheias)
 * fica de fora, como antes.
 */
export function foraDasVagas<D extends DocumentoDoChecklist>(
	vagas: readonly ItemDoChecklist<D>[],
	documentos: readonly D[],
	abertas: ReadonlySet<string> = new Set(),
): ItemDoChecklist<D>[] {
	const ocupados = new Set(vagas.flatMap(v => (v.documento ? [v.documento.id.value] : [])))
	const comVaga = new Set(vagas.map(v => v.tipo))
	const aparece = (d: D) =>
		d.estaVivo || (abertas.has(d.id.value) && aceitaAnexo(d.tipo) && !comVaga.has(d.tipo))
	return documentos
		.filter(d => aparece(d) && !ocupados.has(d.id.value))
		.map(d => ({ tipo: d.tipo, documento: d }))
}

/**
 * Os documentos de fora das vagas que o corretor vê. Com negociação aberta, o de uma negociação
 * anterior sai quando o checklist atual tem vaga do tipo: a vaga vazia já pede o anexo para esta, e
 * ele aparecia como uma segunda linha "Pendente" do mesmo tipo (anexo B, item 28). O de um tipo sem
 * vaga (carteira de trabalho, imposto de renda) fica: é a única linha que o mostra (review da #133).
 * O do onboarding e o da ativa ficam.
 *
 * Morava no site; veio para cá na task 54, para a contagem da aba e a lista saírem da mesma regra.
 */
export function foraDasVagasVisiveis<D extends DocumentoDoChecklist>(
	outros: readonly ItemDoChecklist<D>[],
	negociacaoAtivaId: string | null,
	tiposComVaga: Iterable<TipoDocumento>,
): ItemDoChecklist<D>[] {
	if (!negociacaoAtivaId) return [...outros]
	const comVaga = new Set(tiposComVaga)
	return outros.filter(
		i =>
			!i.documento?.negociacaoId ||
			i.documento.negociacaoId.value === negociacaoAtivaId ||
			!comVaga.has(i.tipo),
	)
}

export interface ChecklistDoCliente<D extends DocumentoDoChecklist = Documento> {
	levas: { leva: Leva; exigidas: Exigencia[]; vagas: ItemDoChecklist<D>[] }[]
	outros: ItemDoChecklist<D>[]
}

const LEVAS: readonly Leva[] = ['PRIMEIRA', 'SEGUNDA']

/**
 * A B09 de um cliente: as duas levas com as vagas da renda e do estado civil dele e os documentos de
 * fora das vagas, como quem lê os vê. O Gerente (`veTudo`) vê todos os de fora; o corretor, sem os de
 * negociação anterior que a vaga atual já pede (`foraDasVagasVisiveis`).
 *
 * É a regra da lista **e** da contagem da aba Documentos (B16, B08): as duas saem daqui, e o número
 * da aba é `documentosNaLista` do mesmo resultado (task 54).
 */
export function checklistDoCliente<D extends DocumentoDoChecklist>(dados: {
	renda: TipoRenda | null
	estadoCivil: EstadoCivil | null
	documentos: readonly D[]
	negociacaoAtivaId: string | null
	abertas: ReadonlySet<string>
	veTudo: boolean
}): ChecklistDoCliente<D> {
	/** O personalizado (task 89) tem a sua vaga, fora das levas e dos "outros": ver `arquivoDaVaga`. */
	const documentos = dados.documentos.filter(d => d.tipo !== TipoDocumento.PERSONALIZADO)
	const levas = LEVAS.map(leva => {
		const exigidas = exigencias(leva, { renda: dados.renda, estadoCivil: dados.estadoCivil })
		return {
			leva,
			exigidas,
			vagas: montarChecklist(exigidas, documentos, dados.negociacaoAtivaId, dados.abertas),
		}
	})
	const vagas = levas.flatMap(l => l.vagas)
	const outros = foraDasVagas(vagas, documentos, dados.abertas)
	return {
		levas,
		outros: dados.veTudo
			? outros
			: foraDasVagasVisiveis(
					outros,
					dados.negociacaoAtivaId,
					vagas.map(v => v.tipo),
				),
	}
}

/** Quantos documentos a B09 mostra: as vagas ocupadas e os de fora delas. A vaga vazia não conta. */
export function documentosNaLista(checklist: ChecklistDoCliente<DocumentoDoChecklist>): number {
	return checklist.levas.flatMap(l => l.vagas).filter(v => v.documento).length + checklist.outros.length
}

/** O que a vaga personalizada lê de um documento (task 89): a entidade e as linhas do banco servem. */
export interface ArquivoDeVaga {
	personalizadoId: string | null
	situacao: SituacaoDocumento
	estaVivo: boolean
}

/**
 * O arquivo que a vaga personalizada mostra (task 89): o vivo; sem vivo, a devolução mais recente, que
 * diz ao corretor o que corrigir; senão nenhum, e a vaga é um pedido pendente. O envio abandonado não
 * conta. Os documentos chegam do mais recente para o mais antigo, como em `montarChecklist`.
 */
export function arquivoDaVaga<D extends ArquivoDeVaga>(vagaId: string, documentos: readonly D[]): D | null {
	const daVaga = documentos.filter(d => d.personalizadoId === vagaId)
	return daVaga.find(d => d.estaVivo) ?? daVaga.find(d => d.situacao === SituacaoDocumento.DEVOLVIDO) ?? null
}

/**
 * Quantas vagas personalizadas a lista mostra com arquivo: é o que somam à contagem da aba Documentos,
 * como as vagas das levas (`documentosNaLista`). O pedido pendente, sem arquivo, não conta, como a vaga
 * vazia das levas.
 */
export function personalizadosComArquivo(documentos: readonly ArquivoDeVaga[]): number {
	const vagas = new Set(documentos.flatMap(d => (d.personalizadoId ? [d.personalizadoId] : [])))
	return [...vagas].filter(vaga => arquivoDaVaga(vaga, documentos) !== null).length
}
