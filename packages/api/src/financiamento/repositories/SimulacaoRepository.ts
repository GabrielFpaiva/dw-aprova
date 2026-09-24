import type { Transaction } from '@shared/types/UnitOfWork'
import type { Simulacao } from '../entities'
export abstract class SimulacaoRepository {
	abstract anexar(simulacao: Simulacao, tx?: Transaction): Promise<void>
	abstract findById(id: string, tx?: Transaction): Promise<Simulacao | null>
	/** A vigente primeiro: `registrada_em desc, id desc` (decisão 12 da spec da simulação por PDF). */
	abstract listarDoProcesso(id: string, tx?: Transaction): Promise<Simulacao[]>
	abstract vigenteDoProcesso(id: string, tx?: Transaction): Promise<Simulacao | null>
}
