import type { TipoRenda } from '@cliente/enums'
import type { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { type Exigencia, exigencias, rendaDaEntrada } from './Exigencias'

export interface DocumentoDevolvido {
	tipo: TipoDocumento
	motivo: string | null
}

export interface PrimeiraLevaDoApp {
	/** Por tipo exigido, os mais recentes do app aguardando revisão ou aprovados, até a quantidade pedida. */
	vigentes: Documento[]
	completa: boolean
	/** Algum vigente sem a conferência do corretor e sem a aprovação do correspondente. */
	aguardandoConferencia: boolean
	/**
	 * A leva inteira conferida pelo corretor (ou já aprovada pelo correspondente): é o que libera a pré-aprovação. O
	 * "Aprovar" do corretor só confere (o Gabriel, sobre a #297, em 20/10): o documento segue esperando o
	 * correspondente.
	 */
	todosConferidos: boolean
	comprovanteEnviado: boolean
	/** Os devolvidos que ainda não foram reenviados: um por vaga que falta, o mais recente primeiro. */
	devolvidos: DocumentoDevolvido[]
	/** Os documentos por trás de `devolvidos`: o Hub os lista na vaga deles, com "Ver", até o reenvio. */
	devolvidosNaLeva: Documento[]
	/** Os documentos de renda devolvidos (contracheque ou extrato): o que desconta da contagem da jornada. */
	rendaDevolvida: number
	identidadeDevolvida: boolean
	/** O que falta da renda da entrada, por tipo (`rendaDaEntrada`): o app escolhe o passo por isto (05C ou 05D). */
	faltamDaRenda: { tipo: TipoDocumento; faltam: number }[]
	/** Cada tipo de renda da entrada com a quantidade pedida: o contracheque a mais não faz as vezes do extrato. */
	rendaCompleta: boolean
}

/** Conferido pelo corretor na pré-aprovação, ou já aprovado pelo correspondente. */
const conferido = (d: Documento) =>
	d.situacao === SituacaoDocumento.APROVADO || d.conferidoPeloCorretorEm !== null

const CONTAM: ReadonlySet<SituacaoDocumento> = new Set([
	SituacaoDocumento.AGUARDANDO_REVISAO,
	SituacaoDocumento.APROVADO,
])

/**
 * A primeira leva que o cliente mandou pelo app (task 29, frente 4): o documento de identidade do celular, os
 * documentos de renda (os contracheques e, quando a leva pedir, o extrato) e o comprovante, pela régua da primeira
 * leva (`exigencias`). É o que a pré-aprovação revisa
 * no Hub, e o que o `GET /jornada` diz ao app (`comprovanteEnviado`, `devolvidos`). Só os documentos do app sem
 * negociação: o que o corretor anexa na negociação é outra conta.
 */
export function primeiraLevaDoApp(
	documentos: readonly Documento[],
	renda: TipoRenda | null,
	/** A régua da leva, com o extrato do informal desde a task 105; os testes podem dar outra. */
	exigidas: readonly Exigencia[] = exigencias('PRIMEIRA', { renda, estadoCivil: null }),
): PrimeiraLevaDoApp {
	const doApp = documentos
		.filter(d => d.negociacaoId === null && d.origem === OrigemDocumento.APP)
		.sort((a, b) => b.enviadoEm.getTime() - a.enviadoEm.getTime())
	const vigentes: Documento[] = []
	const devolvidos: DocumentoDevolvido[] = []
	const devolvidosNaLeva: Documento[] = []
	const daRenda = new Set(rendaDaEntrada(exigidas).map(e => e.tipo))
	const faltamDaRenda: { tipo: TipoDocumento; faltam: number }[] = []
	let completa = true
	for (const { tipo, quantidade } of exigidas) {
		const doTipo = doApp.filter(d => d.tipo === tipo)
		const vivos = doTipo.filter(d => CONTAM.has(d.situacao)).slice(0, quantidade)
		vigentes.push(...vivos)
		const faltam = quantidade - vivos.length
		if (faltam > 0) completa = false
		if (faltam > 0 && daRenda.has(tipo)) faltamDaRenda.push({ tipo, faltam })
		for (const d of doTipo.filter(x => x.situacao === SituacaoDocumento.DEVOLVIDO).slice(0, faltam)) {
			devolvidos.push({ tipo, motivo: d.motivoDevolucao })
			devolvidosNaLeva.push(d)
		}
	}
	return {
		vigentes,
		completa,
		aguardandoConferencia: vigentes.some(d => !conferido(d)),
		todosConferidos: completa && vigentes.every(conferido),
		comprovanteEnviado: vigentes.some(d => d.tipo === TipoDocumento.COMPROVANTE_RESIDENCIA),
		devolvidos,
		devolvidosNaLeva,
		rendaDevolvida: devolvidos.filter(d => daRenda.has(d.tipo)).length,
		identidadeDevolvida: devolvidos.some(d => d.tipo === TipoDocumento.RG_CPF),
		faltamDaRenda,
		rendaCompleta: faltamDaRenda.length === 0,
	}
}
