import type { Pagina } from '@shared/objects'
import { Solicitacao } from '@solicitacao/entities'
import { EstadoSolicitacao } from '@solicitacao/enums'
import { injectable } from 'tsyringe-neo'
import { type FiltroSolicitacao, SolicitacaoRepository } from './SolicitacaoRepository'

/** Copia na escrita e na leitura, pelo caminho do `restore`. Ver a nota no mock do interesse. */
const copiar = (solicitacao: Solicitacao): Solicitacao =>
	Solicitacao.restore({
		id: solicitacao.id.value,
		negociacaoId: solicitacao.negociacaoId.value,
		tipo: solicitacao.tipo,
		solicitanteId: solicitacao.solicitanteId.value,
		motivo: solicitacao.motivo,
		estado: solicitacao.estado,
		unidadeNovaId: solicitacao.unidadeNovaId?.value ?? null,
		decisorId: solicitacao.decisorId?.value ?? null,
		motivoDecisao: solicitacao.motivoDecisao,
		decididaEm: solicitacao.decididaEm,
		criadaEm: solicitacao.criadaEm,
	})

@injectable()
export class MockSolicitacaoRepository extends SolicitacaoRepository {
	private readonly registros = new Map<string, Solicitacao>()

	async findById(id: string): Promise<Solicitacao | null> {
		const guardada = this.registros.get(id)
		return guardada ? copiar(guardada) : null
	}

	async findPendenteDaNegociacao(negociacaoId: string): Promise<Solicitacao | null> {
		const achada = [...this.registros.values()].find(
			solicitacao =>
				solicitacao.negociacaoId.value === negociacaoId && solicitacao.estado === EstadoSolicitacao.PENDENTE,
		)
		return achada ? copiar(achada) : null
	}

	/**
	 * A entidade não carrega `createdAt`, então o mais novo primeiro aqui é a ordem de
	 * inserção invertida — o mesmo que `MockNegociacaoRepository` faz, e o mais perto do
	 * `ORDER BY created_at DESC` do Drizzle sem inventar um relógio.
	 */
	async findMany(filtro: FiltroSolicitacao, pagina: Pagina): Promise<Solicitacao[]> {
		const todas = [...this.registros.values()].reverse().filter(solicitacao => {
			if (filtro.solicitanteId && solicitacao.solicitanteId.value !== filtro.solicitanteId) return false
			if (filtro.estado && solicitacao.estado !== filtro.estado) return false
			return true
		})

		return todas.slice(pagina.offset, pagina.offset + pagina.limite).map(copiar)
	}

	async save(solicitacao: Solicitacao): Promise<void> {
		this.registros.set(solicitacao.id.value, copiar(solicitacao))
	}
}
