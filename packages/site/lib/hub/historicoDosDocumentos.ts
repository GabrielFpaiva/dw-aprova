import type { ItemDoHistorico } from '@/components/hub/Historico'
import { papelLegivel } from '@/lib/papeis'
import { diaMes, hora } from './formatar'

export type EventoDoHistorico =
	| 'ENVIADO_NO_APP'
	| 'ANEXADO'
	| 'APROVADO'
	| 'CORRECAO_SOLICITADA'
	| 'ABANDONADO'
	| 'ABERTO'
	| 'BAIXADO'

/** O que `GET /clientes/:id/documentos/historico` devolve por evento (`HistoricoDosDocumentos`, na API). */
export interface EventoDoHistoricoLido {
	id: string
	documentoId: string
	tipo: string
	tentativa: number
	evento: EventoDoHistorico
	em: Date
	/** Nulo quando quem agiu foi o cliente (app) ou o sistema (rotina). */
	autor: { nome: string | null; papel: string | null } | null
	autorTipo: 'USUARIO' | 'CLIENTE' | 'SISTEMA'
	/** Quem lê é quem agiu: "você". */
	doLeitor: boolean
	motivo: string | null
	finalidade: 'ENVIAR_CAIXA' | 'ANEXAR_EXIGENCIA' | 'OUTRO' | null
}

/** Uma linha do histórico, com o evento para a tela escolher a marca (abrir e baixar têm a sua). */
export type ItemDoHistoricoDoDocumento = Omit<ItemDoHistorico, 'icone'> & { evento: EventoDoHistorico }

export interface GrupoDoHistorico {
	tipo: string
	nome: string
	itens: ItemDoHistoricoDoDocumento[]
}

/** As opções da C07, como frase. O banco não é sempre a Caixa. */
const FINALIDADE: Record<NonNullable<EventoDoHistoricoLido['finalidade']>, string> = {
	ENVIAR_CAIXA: 'Para enviar ao banco',
	ANEXAR_EXIGENCIA: 'Para anexar a uma exigência',
	OUTRO: 'Para outra finalidade',
}

/** "por você", "por Rodrigo Caldas", ou pelo papel de quem saiu sem nome. */
function porQuem(e: EventoDoHistoricoLido): string {
	if (e.doLeitor) return 'por você'
	if (e.autor?.nome) return `por ${e.autor.nome}`
	if (e.autor?.papel) return `pelo ${papelLegivel(e.autor.papel).toLowerCase()}`
	return 'pela equipe'
}

const quando = (em: Date) => `${diaMes(em)} · ${hora(em)}`

/**
 * A linha do tempo da B09 (task 14): um grupo por tipo de documento — o que mexeu por último
 * primeiro —, e dentro dele os eventos na ordem em que aconteceram, como o histórico do atendimento
 * (A16). O anexo seguinte a uma correção ou a um envio não concluído é um "Reanexado"; o último
 * anexo, ainda sem revisão, fica em andamento.
 */
export function montarHistoricoDosDocumentos(
	eventos: readonly EventoDoHistoricoLido[],
	nomeDoTipo: (tipo: string) => string,
): GrupoDoHistorico[] {
	const porTipo = new Map<string, EventoDoHistoricoLido[]>()
	const lidos = eventos
		.map(e => ({ ...e, em: new Date(e.em) }))
		.sort((a, b) => a.em.getTime() - b.em.getTime())
	for (const e of lidos) porTipo.set(e.tipo, [...(porTipo.get(e.tipo) ?? []), e])

	const grupos = [...porTipo.entries()].map(([tipo, doTipo]) => {
		/** Correções e envios não concluídos que ainda esperam o arquivo novo. */
		let aReenviar = 0
		const itens = doTipo.map((e, i): ItemDoHistoricoDoDocumento => {
			const base = { id: e.id, quando: quando(e.em), evento: e.evento }
			switch (e.evento) {
				case 'ENVIADO_NO_APP':
				case 'ANEXADO': {
					const reenvio = aReenviar > 0
					if (reenvio) aReenviar -= 1
					const rotulo =
						e.evento === 'ENVIADO_NO_APP'
							? `${reenvio ? 'Reenviado' : 'Enviado'} pelo cliente no app`
							: `${reenvio ? 'Reanexado' : 'Anexado'} ${porQuem(e)}`
					// ainda sem revisão depois dele: o documento está em revisão agora
					const emRevisao = !doTipo
						.slice(i + 1)
						.some(d => d.documentoId === e.documentoId && !['ABERTO', 'BAIXADO'].includes(d.evento))
					return emRevisao
						? { ...base, rotulo, tom: 'atual', texto: 'Em revisão' }
						: { ...base, rotulo, tom: 'feito' }
				}
				case 'APROVADO':
					return { ...base, rotulo: `Aprovado ${porQuem(e)}`, tom: 'feito' }
				case 'CORRECAO_SOLICITADA':
					aReenviar += 1
					return {
						...base,
						rotulo: `Correção solicitada ${porQuem(e)}`,
						tom: 'falha',
						texto: e.motivo ?? undefined,
					}
				case 'ABANDONADO':
					aReenviar += 1
					return {
						...base,
						rotulo: 'Envio não concluído',
						tom: 'pausa',
						texto:
							e.autorTipo === 'SISTEMA'
								? 'O arquivo não chegou; o sistema liberou a vaga'
								: 'Outro arquivo foi anexado no lugar',
					}
				case 'ABERTO':
					return { ...base, rotulo: `Aberto ${porQuem(e)}`, tom: 'comentario' }
				// o que sobra é o download (o `switch` cobre os sete)
				default:
					return {
						...base,
						rotulo: `Baixado ${porQuem(e)}`,
						tom: 'comentario',
						texto: e.finalidade ? FINALIDADE[e.finalidade] : undefined,
					}
			}
		})
		return { tipo, nome: nomeDoTipo(tipo), itens, ultimo: doTipo.at(-1)?.em.getTime() ?? 0 }
	})

	return grupos.sort((a, b) => b.ultimo - a.ultimo).map(({ ultimo: _, ...grupo }) => grupo)
}
