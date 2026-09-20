import type { EscopoDeClientes } from '@cliente/objects'
import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'
import type { Visita } from '@visita/entities'

export interface FiltroDeVisitas {
	clienteId?: string
	interesseId?: string
	/** Janela fechada sobre `inicioEm`, que é a agenda do corretor. */
	de?: Date
	ate?: Date
}

export interface Remarcacao {
	visitaId: string
	inicioAnterior: Date
	fimAnterior: Date
	inicioNovo: Date
	fimNovo: Date
	motivo: string | null
	remarcadoPor: string | null
}

export abstract class VisitaRepository {
	/**
	 * É a leitura de quem vai gravar: a implementação Drizzle trava a linha (`FOR UPDATE`),
	 * então transições concorrentes sobre a mesma visita se enfileiram em vez de uma apagar
	 * a outra. Passa por aqui `carregarVisitaNoAlcance`, usado por reagendar, cancelar e
	 * desfecho.
	 */
	abstract findById(id: string, tx?: Transaction): Promise<Visita | null>

	/**
	 * A visita viva daquele interesse, se houver. `AgendarVisita` não a usa para decidir —
	 * quem arbitra a corrida é o índice parcial — mas a leitura serve ao Hub, que precisa
	 * dizer na tela 25 se já existe visita marcada.
	 */
	abstract findVivaDoInteresse(interesseId: string, tx?: Transaction): Promise<Visita | null>

	abstract findMany(
		escopo: EscopoDeClientes,
		filtro: FiltroDeVisitas,
		pagina: Pagina,
		tx?: Transaction,
	): Promise<Visita[]>

	abstract save(visita: Visita, tx?: Transaction): Promise<void>

	/** Append-only. Vai junto com o `save()` da visita, na mesma transação. */
	abstract registrarRemarcacao(remarcacao: Remarcacao, tx?: Transaction): Promise<void>

	abstract historicoDaVisita(visitaId: string, tx?: Transaction): Promise<Remarcacao[]>
}
