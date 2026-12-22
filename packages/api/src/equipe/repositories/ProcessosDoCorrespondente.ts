import type { Transaction } from '@shared/types/UnitOfWork'

export interface MovimentoDeProcesso {
	readonly processoId: string
	/** Nulo quando o processo estava sem dono — a fila de decisão do administrador. */
	readonly origemId: string | null
}

/**
 * A porta para os processos de financiamento, que ainda não existem.
 *
 * A carga do correspondente é contagem derivada, nunca coluna: contador denormalizado em
 * `usuario` divergiria da fonte no primeiro erro de transação, e a divergência apareceria
 * como distribuição injusta — o correspondente com contador errado deixa de receber, ou
 * recebe demais, e ninguém consegue explicar por quê.
 *
 * `Negociacao` e o processo da Caixa são de outra sprint. Este port existe para que a regra
 * de distribuição seja escrita e provada agora, contra o mock, e para que trocar a
 * implementação depois não toque em usecase nenhum.
 */
export abstract class ProcessosDoCorrespondente {
	/**
	 * Quantos processos abertos cada um destes ids tem. Todo id pedido volta no mapa, com
	 * zero quando não tem nenhum — omitir a chave obrigaria cada chamador a lembrar do
	 * `?? 0`, e quem esquecesse trataria "sem carga" como "sem resposta".
	 */
	abstract contarAbertosPorCorrespondente(ids: string[], tx?: Transaction): Promise<Map<string, number>>

	/**
	 * Os ids dos processos abertos deste correspondente: o que a desativação dele precisa passar
	 * adiante (anexo B, item 43), para nenhum ficar preso a uma conta inativa.
	 */
	abstract listarAbertosDe(correspondenteId: string, tx?: Transaction): Promise<string[]>

	/**
	 * Move todos os processos para o destino, ou nenhum.
	 *
	 * Falha com `PROCESSO_NAO_ENCONTRADO` se algum id não existe ou já está encerrado. Lote
	 * parcial deixaria a carga inconsistente sem como reconstruir quem estava com o quê.
	 *
	 * `esperadoId` (revisão da #441): o correspondente que a tela via em todos, `null` para "sem correspondente". As
	 * linhas são lidas `for update`; se alguma já é de outro, falha com `CORRESPONDENTE_MUDOU` sem mover nada.
	 */
	abstract transferir(
		processoIds: string[],
		destinoId: string,
		tx?: Transaction,
		esperadoId?: string | null,
	): Promise<MovimentoDeProcesso[]>

	/**
	 * Move todos os abertos da origem para o destino (task 26, "Redistribuir" pela linha). Lê as linhas
	 * `for update` pela origem e só move as que ainda são dela: o processo que outra transação passou
	 * adiante não volta (review da #256). Lista vazia quando a origem não tem nada aberto.
	 */
	abstract transferirDaOrigem(
		origemId: string,
		destinoId: string,
		tx: Transaction,
	): Promise<MovimentoDeProcesso[]>
}
