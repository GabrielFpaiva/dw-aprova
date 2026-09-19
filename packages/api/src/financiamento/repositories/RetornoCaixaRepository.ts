import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'
import type { RetornoCaixa } from '../entities'
export abstract class RetornoCaixaRepository {
	abstract anexar(retorno: RetornoCaixa, tx?: Transaction): Promise<void>
	abstract listarDoProcesso(id: string, tx?: Transaction): Promise<RetornoCaixa[]>
	abstract marcarResolvido(retorno: RetornoCaixa, tx?: Transaction): Promise<void>
	abstract listarExigenciasAbertasDoCorretor(
		corretorId: string | undefined,
		pagina: Pagina,
		tx?: Transaction,
	): Promise<RetornoCaixa[]>
}
