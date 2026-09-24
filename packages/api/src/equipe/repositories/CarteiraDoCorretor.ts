import type { Transaction } from '@shared/types/UnitOfWork'

/** O que mudou de mãos, por tipo — é o que a auditoria da transferência grava. */
export interface CarteiraMovida {
	readonly clientes: number
	readonly negociacoes: number
	readonly interesses: number
	readonly visitas: number
}

/**
 * A carteira de um corretor: o que ele atende hoje (plano da fase 2B, decisão 1).
 *
 * Clientes, negociações ativas, interesses vivos e visitas agendadas. O interesse entra porque é
 * por ele que se decide quem avança e quem agenda: sem movê-lo, o corretor novo recebe o cliente e
 * não age sobre nada dele. O histórico — negociação encerrada, interesse encerrado, visita com
 * desfecho — fica com quem atendeu.
 *
 * Em lote e não por entidade (decisão 2): carregar a carteira inteira para trocar uma coluna não se
 * paga, e a guarda que importa — só move o que é da origem — é o `where` de cada `update`.
 */
export abstract class CarteiraDoCorretor {
	/** Quanto o corretor ainda atende. Zero é carteira vazia: nada fica preso se ele sair. */
	abstract tamanho(corretorId: string, tx?: Transaction): Promise<number>

	/**
	 * A carga que a distribuição do cliente do app compara (fase 2C, decisão 1): quantos clientes cada
	 * corretor está atendendo — negociação ativa, interesse vivo, lead aberto ou jornada não concluída.
	 * Todo id pedido volta no mapa, com zero quando não atende ninguém (o molde de
	 * `ProcessosDoCorrespondente.contarAbertosPorCorrespondente`).
	 */
	abstract emAtendimento(corretorIds: string[], tx?: Transaction): Promise<Map<string, number>>

	/** Move tudo o que está vivo da origem para o destino. Chamar dentro da transação do usecase. */
	abstract transferir(origemId: string, destinoId: string, tx: Transaction): Promise<CarteiraMovida>
}
