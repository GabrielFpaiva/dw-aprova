import type { Empreendimento, Endereco, Unidade } from '@estoque/entities'
import type { EstadoUnidade } from '@estoque/enums'
import type { Transaction } from '@shared/types/UnitOfWork'

export interface UnidadeHistorico {
	readonly id?: string
	readonly unidadeId: string
	readonly de: EstadoUnidade
	readonly para: EstadoUnidade
	readonly motivo: string | null
	readonly usuarioId: string
	readonly criadoEm?: Date
}

export interface FiltroEmpreendimento {
	publicado?: boolean
}

export interface FiltroUnidade {
	empreendimentoId: string
	estado?: EstadoUnidade
}

export abstract class EmpreendimentoRepository {
	abstract findById(id: string, tx?: Transaction): Promise<Empreendimento | null>
	abstract list(filtro?: FiltroEmpreendimento, tx?: Transaction): Promise<Empreendimento[]>
	abstract save(empreendimento: Empreendimento, tx?: Transaction): Promise<void>
	abstract updateMetadata(empreendimento: Empreendimento, tx?: Transaction): Promise<void>
	abstract updatePublicacao(id: string, publicado: boolean, tx?: Transaction): Promise<void>
	/** A transação da ação, onde o evento de auditoria também é gravado. */
	abstract withTransaction<T>(fn: (tx: Transaction) => Promise<T>): Promise<T>
}

export interface Faixa {
	readonly de: number
	readonly ate: number
}

/** Quartos e metragem das unidades disponíveis de um empreendimento: o menor e o maior. */
export interface FaixasDasDisponiveis {
	readonly quartos: Faixa
	readonly metragem: Faixa
}

export abstract class UnidadeRepository {
	abstract findById(id: string, tx?: Transaction): Promise<Unidade | null>
	/**
	 * A mesma leitura com a linha travada (`FOR UPDATE`) até o commit: para quem grava a partir do
	 * valor da unidade. A assinatura do contrato congela o valor como VGV (task 70) e trava a unidade
	 * depois da negociação, a mesma ordem do cancelamento (review da #188).
	 */
	abstract findByIdTravada(id: string, tx: Transaction): Promise<Unidade | null>
	/**
	 * A unidade, só se o empreendimento dela está publicado; senão, `null`. É a porta de quem escolhe
	 * unidade para um cliente (interesse, negociação, troca): `publicado` é o que o app mostra (#141,
	 * item 42) e, desde 29/09, também o que está à venda para o corretor — pré-lançamento é o que o
	 * Gerente ainda não publicou (decisões da supertask, itens 3 e 10).
	 */
	abstract findAVenda(id: string, tx?: Transaction): Promise<Unidade | null>
	abstract list(filtro: FiltroUnidade, tx?: Transaction): Promise<Unidade[]>
	/**
	 * As faixas das unidades `DISPONIVEL` de cada empreendimento pedido, numa leitura só (a vitrine
	 * anônima da landing, task 74). Empreendimento sem unidade disponível fica fora do mapa.
	 */
	abstract faixasDasDisponiveis(
		empreendimentoIds: readonly string[],
		tx?: Transaction,
	): Promise<Map<string, FaixasDasDisponiveis>>
	abstract existsByLocation(
		empreeendimentoId: string,
		bloco: string,
		numero: string,
		excludeId?: string,
		tx?: Transaction,
	): Promise<boolean>
	abstract save(unidade: Unidade, tx?: Transaction): Promise<void>
	abstract updateMetadata(unidade: Unidade, tx?: Transaction): Promise<void>
	abstract updateState(
		unidadeId: string,
		de: EstadoUnidade,
		para: EstadoUnidade,
		motivoBloqueio: string | null,
		tx?: Transaction,
	): Promise<boolean>
	abstract withTransaction<T>(fn: (tx: Transaction) => Promise<T>): Promise<T>
	abstract saveHistorico(historico: UnidadeHistorico, tx?: Transaction): Promise<void>
	abstract listHistorico(unidadeId: string, tx?: Transaction): Promise<UnidadeHistorico[]>
}

export type { Endereco }
