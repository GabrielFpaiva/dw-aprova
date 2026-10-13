import type { Transaction } from '@shared/types/UnitOfWork'

/** O que mudou de mãos, por tipo — é o que a auditoria da transferência grava. */
export interface CarteiraMovida {
	readonly clientes: number
	readonly negociacoes: number
	readonly interesses: number
	readonly visitas: number
	/** O lead da captura de que ele é responsável (task 63): sem cliente, a carteira mora no lead. */
	readonly leads: number
}

/** O que mudou de mãos com um cliente só (task 63): o aceite do envio do lead. */
export interface ClienteMovido {
	/** O corretor de antes; nulo quando o cliente não tinha (o do app sem link, o que o Gerente cadastrou). */
	readonly deId: string | null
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
	 * O `tamanho` de vários corretores de uma vez, pela mesma régua (task 26): a D03 só oferece o
	 * "Redistribuir" a quem tem o que passar, e é isto que a transferência e a troca de papel conferem.
	 * Todo id pedido volta no mapa, com zero quando a carteira está vazia.
	 */
	abstract tamanhosPorCorretor(corretorIds: string[], tx?: Transaction): Promise<Map<string, number>>

	/**
	 * A carga que a distribuição do cliente do app compara (fase 2C, decisão 1): quantos clientes cada
	 * corretor está atendendo — negociação ativa, interesse vivo, lead aberto ou jornada não concluída.
	 * Todo id pedido volta no mapa, com zero quando não atende ninguém (o molde de
	 * `ProcessosDoCorrespondente.contarAbertosPorCorrespondente`).
	 */
	abstract emAtendimento(corretorIds: string[], tx?: Transaction): Promise<Map<string, number>>

	/** Move tudo o que está vivo da origem para o destino. Chamar dentro da transação do usecase. */
	abstract transferir(origemId: string, destinoId: string, tx: Transaction): Promise<CarteiraMovida>

	/**
	 * Move o vivo de um cliente só para o destino (task 63, que absorveu a 51): o cliente, a negociação
	 * ativa, os interesses vivos e as visitas agendadas dele — o mesmo recorte de `transferir`. Quem chama
	 * trava o cliente antes (`ClienteRepository.findByIdForUpdate`).
	 */
	abstract transferirCliente(clienteId: string, destinoId: string, tx: Transaction): Promise<ClienteMovido>
}
