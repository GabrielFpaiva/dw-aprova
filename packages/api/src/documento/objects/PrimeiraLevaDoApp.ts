import type { TipoRenda } from '@cliente/enums'
import type { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { exigencias } from './Exigencias'

export interface DocumentoDevolvido {
	tipo: TipoDocumento
	motivo: string | null
}

export interface PrimeiraLevaDoApp {
	/** Por tipo exigido, os mais recentes do app aguardando revisão ou aprovados, até a quantidade pedida. */
	vigentes: Documento[]
	completa: boolean
	aguardandoRevisao: boolean
	todosAprovados: boolean
	comprovanteEnviado: boolean
	/** Os devolvidos que ainda não foram reenviados: um por vaga que falta, o mais recente primeiro. */
	devolvidos: DocumentoDevolvido[]
	contrachequesDevolvidos: number
	identidadeDevolvida: boolean
}

const CONTAM: ReadonlySet<SituacaoDocumento> = new Set([
	SituacaoDocumento.AGUARDANDO_REVISAO,
	SituacaoDocumento.APROVADO,
])

/**
 * A primeira leva que o cliente mandou pelo app (task 29, frente 4): o documento de identidade da Didit, os
 * contracheques da renda e o comprovante, pela régua da primeira leva (`exigencias`). É o que a pré-aprovação revisa
 * no Hub, e o que o `GET /jornada` diz ao app (`comprovanteEnviado`, `devolvidos`). Só os documentos do app sem
 * negociação: o que o corretor anexa na negociação é outra conta.
 */
export function primeiraLevaDoApp(
	documentos: readonly Documento[],
	renda: TipoRenda | null,
): PrimeiraLevaDoApp {
	const doApp = documentos
		.filter(d => d.negociacaoId === null && d.origem === OrigemDocumento.APP)
		.sort((a, b) => b.enviadoEm.getTime() - a.enviadoEm.getTime())
	const vigentes: Documento[] = []
	const devolvidos: DocumentoDevolvido[] = []
	let completa = true
	for (const { tipo, quantidade } of exigencias('PRIMEIRA', renda)) {
		const doTipo = doApp.filter(d => d.tipo === tipo)
		const vivos = doTipo.filter(d => CONTAM.has(d.situacao)).slice(0, quantidade)
		vigentes.push(...vivos)
		const faltam = quantidade - vivos.length
		if (faltam > 0) completa = false
		for (const d of doTipo.filter(x => x.situacao === SituacaoDocumento.DEVOLVIDO).slice(0, faltam)) {
			devolvidos.push({ tipo, motivo: d.motivoDevolucao })
		}
	}
	return {
		vigentes,
		completa,
		aguardandoRevisao: vigentes.some(d => d.situacao === SituacaoDocumento.AGUARDANDO_REVISAO),
		todosAprovados: completa && vigentes.every(d => d.situacao === SituacaoDocumento.APROVADO),
		comprovanteEnviado: vigentes.some(d => d.tipo === TipoDocumento.COMPROVANTE_RESIDENCIA),
		devolvidos,
		contrachequesDevolvidos: devolvidos.filter(d => d.tipo === TipoDocumento.CONTRACHEQUE).length,
		identidadeDevolvida: devolvidos.some(d => d.tipo === TipoDocumento.RG_CPF),
	}
}
