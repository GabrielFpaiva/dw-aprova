import type { Transaction } from '@shared/types/UnitOfWork'
import type { Simulacao } from '../entities'
export abstract class SimulacaoRepository {
	abstract anexar(simulacao: Simulacao, tx?: Transaction): Promise<void>
	abstract listarDoProcesso(id: string, tx?: Transaction): Promise<Simulacao[]>
	abstract vigenteDoProcesso(id: string, tx?: Transaction): Promise<Simulacao | null>
}
