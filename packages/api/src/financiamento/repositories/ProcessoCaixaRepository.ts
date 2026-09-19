import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'
import type { ProcessoCaixa } from '../entities'
import type { EtapaProcesso } from '../enums'
export interface FiltroProcessos {
	etapa?: EtapaProcesso
	correspondenteId?: string
}
export abstract class ProcessoCaixaRepository {
	abstract findById(id: string, tx?: Transaction): Promise<ProcessoCaixa | null>
	abstract findVivoDaNegociacao(id: string, tx?: Transaction): Promise<ProcessoCaixa | null>
	/** Mais recente da negociação ativa, inclusive recusado/assinado para o app ver o desfecho. */
	abstract findAtivoDoCliente(id: string, tx?: Transaction): Promise<ProcessoCaixa | null>
	abstract listar(filtro: FiltroProcessos, pagina: Pagina, tx?: Transaction): Promise<ProcessoCaixa[]>
	abstract salvar(processo: ProcessoCaixa, tx?: Transaction): Promise<void>
}
