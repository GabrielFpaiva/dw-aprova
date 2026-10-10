import type { TomSelo } from '@/components/hub/Selo'
import { ErroDaApi } from './api'
import { textoGeralDaAcao } from './falhas'

/**
 * O follow-up mensal (task 71, decisão 13 da supertask de 29/09): o cliente que não seguiu — crédito
 * recusado ou condicionado, desistência pela parcela — volta ao corretor a cada 30 dias. As listas daqui
 * são as da API (`MotivoDoFollowUp`, `DesfechoDoContato`), na mesma ordem (`followUp.test.ts` compara).
 */
export const MOTIVOS_DO_FOLLOW_UP = [
	{ valor: 'CREDITO_RECUSADO', rotulo: 'Crédito recusado', tom: 'danger' },
	{ valor: 'CREDITO_CONDICIONADO', rotulo: 'Crédito condicionado', tom: 'warn' },
	{ valor: 'DESISTENCIA_PELA_PARCELA', rotulo: 'Desistiu pela parcela', tom: 'neutro' },
] as const satisfies readonly { valor: string; rotulo: string; tom: TomSelo }[]

/** O que o contato registra: o próximo em 30 dias, ou o fim. */
export const DESFECHOS_DO_CONTATO = [
	{ valor: 'PROXIMO', rotulo: 'Falei com o cliente · o próximo contato fica para daqui a 30 dias' },
	{ valor: 'SEM_INTERESSE', rotulo: 'Sem interesse · encerra o follow-up' },
	{ valor: 'RETOMOU', rotulo: 'O cliente vai retomar · encerra o follow-up' },
] as const

export type DesfechoDoContato = (typeof DESFECHOS_DO_CONTATO)[number]['valor']

/** O motivo com o rótulo e o tom do selo. O que o site ainda não conhece sai legível, neutro. */
export function motivoDoFollowUp(motivo: string): { rotulo: string; tom: TomSelo } {
	const conhecido = MOTIVOS_DO_FOLLOW_UP.find(m => m.valor === motivo)
	if (conhecido) return { rotulo: conhecido.rotulo, tom: conhecido.tom }
	const texto = motivo.toLowerCase().replaceAll('_', ' ')
	return { rotulo: texto.charAt(0).toUpperCase() + texto.slice(1), tom: 'neutro' }
}

const SITUACOES: Record<string, { rotulo: string; tom: TomSelo }> = {
	ATRASADO: { rotulo: 'Atrasado', tom: 'danger' },
	HOJE: { rotulo: 'Hoje', tom: 'warn' },
	AGENDADO: { rotulo: 'Agendado', tom: 'info' },
}

/** A situação do próximo contato (a API a calcula na leitura); a desconhecida é um selo neutro. */
export function situacaoDoFollowUp(situacao: string): { rotulo: string; tom: TomSelo } {
	return SITUACOES[situacao] ?? { rotulo: situacao.toLowerCase(), tom: 'neutro' }
}

/** `aaaa-mm-dd` → `dd/mm/aaaa`, sem passar por `Date` (o dia civil não tem fuso). */
export function diaDoContato(dia: string): string {
	const [ano, mes, d] = dia.split('-')
	return ano && mes && d ? `${d}/${mes}/${ano}` : dia
}

/** `GET /follow-ups`. */
export const CAMINHO_DOS_FOLLOW_UPS = '/follow-ups'
/** `POST /follow-ups/:id/contato`. */
export const caminhoDoContato = (id: string) => `/follow-ups/${id}/contato`

const GENERICA = 'Não foi possível registrar o contato. Tente de novo.'

/**
 * O que a lista diz quando a API recusa o contato. As três são de linha velha — outra aba registrou,
 * o follow-up passou a outro corretor, o cliente voltou a negociar —: a tela relê a lista e diz o que
 * houve sobre ela.
 */
export function mensagemDoErroDoFollowUp(erro: unknown): string {
	// 401, 403 e a falha depois do commit antes do mapa: quem chama direto não passa pelo `useAcao` (task 48)
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	if (!(erro instanceof ErroDaApi)) return GENERICA
	switch (erro.codigo) {
		case 'FOLLOW_UP_ENCERRADO':
			return 'Este follow-up já foi encerrado. A lista foi atualizada.'
		case 'FOLLOW_UP_RETOMADO':
			return 'O cliente voltou a negociar, e o follow-up saiu da lista.'
		case 'FOLLOW_UP_NAO_ENCONTRADO':
			return 'Este follow-up não está mais com você. A lista foi atualizada.'
		default:
			return GENERICA
	}
}

/** A recusa que diz que a linha estava velha: a tela relê a lista e fecha o diálogo. */
export function linhaVelhaDoFollowUp(erro: unknown): boolean {
	return (
		erro instanceof ErroDaApi &&
		['FOLLOW_UP_ENCERRADO', 'FOLLOW_UP_RETOMADO', 'FOLLOW_UP_NAO_ENCONTRADO'].includes(erro.codigo ?? '')
	)
}

/**
 * O que a tela diz depois do cancelamento marcado "pela parcela" (task 71). A API nova responde com o
 * `followUpId`; a de antes (a Vercel costuma subir antes do Render) descarta o campo do pedido, cancela
 * sem agendar e responde sem ele — e a tela diz que o follow-up não foi agendado, em vez de fingir.
 * O dia vem da resposta (`proximoContatoEm`): o follow-up que o cliente já tinha continua com a data
 * dele, e "em 30 dias" seria mentira (review da #191). Sem o dia na resposta, o aviso não diz prazo.
 * Sem a marca, nada a dizer.
 */
export function avisoDoCancelamento(
	pediuFollowUp: boolean,
	resposta: unknown,
): { tom: 'ok' | 'falha'; texto: string } | null {
	if (!pediuFollowUp) return null
	const r = (typeof resposta === 'object' && resposta !== null ? resposta : {}) as {
		followUpId?: unknown
		followUpNovo?: unknown
		proximoContatoEm?: unknown
	}
	if (typeof r.followUpId !== 'string') {
		return {
			tom: 'falha',
			texto:
				'Negociação cancelada, mas o follow-up não foi agendado: o servidor ainda não tem o follow-up mensal. Anote o cliente para voltar a falar com ele.',
		}
	}
	if (typeof r.proximoContatoEm !== 'string') {
		return { tom: 'ok', texto: 'Negociação cancelada. O cliente entrou no follow-up mensal.' }
	}
	const dia = diaDoContato(r.proximoContatoEm)
	return r.followUpNovo === false
		? {
				tom: 'ok',
				texto: `Negociação cancelada. O cliente já estava no follow-up; o próximo contato continua em ${dia}.`,
			}
		: { tom: 'ok', texto: `Negociação cancelada. O próximo contato do follow-up fica para ${dia}.` }
}
