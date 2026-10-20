import type { TipoNotificacao } from '@shared/notificacao'
import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'

export interface NotificacaoResumo {
	id: string
	tipo: TipoNotificacao
	titulo: string
	descricao: string
	entidade: string
	entidadeId: string
	clienteId: string | null
	lida: boolean
	criadaEm: Date
}

export interface FiltroDeNotificacoes {
	naoLidas: boolean
	tipos?: readonly TipoNotificacao[]
}

/** As abas da `G02`: "Todas 18 · Não lidas 6" e o total por tipo, que o front agrupa. */
export interface ContagemDeNotificacoes {
	total: number
	naoLidas: number
	porTipo: Partial<Record<TipoNotificacao, number>>
	/** As não lidas por tipo, para os seletores da aba "Não lidas" (filtros de 20/10); só os tipos com alguma. */
	naoLidasPorTipo: Partial<Record<TipoNotificacao, number>>
}

/**
 * A central de uma pessoa. Toda consulta leva o `destinatarioId`, que o usecase tira da sessão:
 * não existe caminho para ler ou marcar a notificação de outro.
 *
 * Só Drizzle, nos três modos, como `LeiturasDoHub`: a tabela é preenchida pelo gancho da
 * auditoria, que grava no Postgres — um Mock aqui nunca teria o que mostrar.
 */
export abstract class NotificacaoRepository {
	abstract listar(
		destinatarioId: string,
		filtro: FiltroDeNotificacoes,
		pagina: Pagina,
		tx?: Transaction,
	): Promise<NotificacaoResumo[]>

	abstract contar(destinatarioId: string, tx?: Transaction): Promise<ContagemDeNotificacoes>

	/** `null` quando não existe ou é de outra pessoa. */
	abstract lidaEm(
		id: string,
		destinatarioId: string,
		tx?: Transaction,
	): Promise<{ lidaEm: Date | null } | null>

	/** Só marca a que ainda não foi lida: a primeira leitura é a que vale. */
	abstract marcarLida(id: string, destinatarioId: string, tx?: Transaction): Promise<void>

	/**
	 * Devolve quantas estavam não lidas. Com `tipos`, só desses tipos ("Marcar estas como lidas"); `tipos` vazio
	 * não marca nada, nunca todas.
	 */
	abstract marcarTodasLidas(
		destinatarioId: string,
		filtro: { tipos?: readonly TipoNotificacao[] },
		tx?: Transaction,
	): Promise<number>
}
