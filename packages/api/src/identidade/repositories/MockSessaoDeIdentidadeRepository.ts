import { SessaoDeIdentidade, type SessaoDeIdentidadeProps } from '@identidade/entities'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { SessaoDeIdentidadeRepository } from './SessaoDeIdentidadeRepository'

const ler = (p: SessaoDeIdentidadeProps) => SessaoDeIdentidade.restore({ ...p })

/** A ordem do Drizzle: a última ida à Didit, a que nunca foi primeiro. */
const ultimaIda = (p: SessaoDeIdentidadeProps) => p.consultadaEm?.getTime() ?? Number.NEGATIVE_INFINITY

@injectable()
export class MockSessaoDeIdentidadeRepository extends SessaoDeIdentidadeRepository {
	private readonly linhas = new Map<string, SessaoDeIdentidadeProps>()

	async save(sessao: SessaoDeIdentidade, _tx?: Transaction): Promise<void> {
		this.linhas.set(sessao.id.value, sessao.props())
	}

	async insertIfNew(sessao: SessaoDeIdentidade, _tx: Transaction): Promise<boolean> {
		if ([...this.linhas.values()].some(l => l.sessaoDidit === sessao.sessaoDidit)) return false
		this.linhas.set(sessao.id.value, sessao.props())
		return true
	}

	async findBySessaoDidit(sessaoDidit: string, _tx?: Transaction): Promise<SessaoDeIdentidade | null> {
		const p = [...this.linhas.values()].find(l => l.sessaoDidit === sessaoDidit)
		return p ? ler(p) : null
	}

	async findUltimaDoCliente(clienteId: string, _tx?: Transaction): Promise<SessaoDeIdentidade | null> {
		const [p] = [...this.linhas.values()]
			.filter(l => l.clienteId === clienteId)
			.sort((a, b) => b.criadaEm.getTime() - a.criadaEm.getTime() || b.id.localeCompare(a.id))
		return p ? ler(p) : null
	}

	async countDoClienteDesde(clienteId: string, desde: Date, _tx?: Transaction): Promise<number> {
		return [...this.linhas.values()].filter(l => l.clienteId === clienteId && l.criadaEm >= desde).length
	}

	async findPendentesDeApagar(limite: number, _tx?: Transaction): Promise<SessaoDeIdentidade[]> {
		return [...this.linhas.values()]
			.filter(l => l.decididaEm !== null && l.apagadaNaDiditEm === null)
			.sort(
				(a, b) =>
					ultimaIda(a) - ultimaIda(b) || (a.decididaEm?.getTime() ?? 0) - (b.decididaEm?.getTime() ?? 0),
			)
			.slice(0, limite)
			.map(ler)
	}

	async findSemDecisaoAntesDe(antes: Date, limite: number, _tx?: Transaction): Promise<SessaoDeIdentidade[]> {
		return [...this.linhas.values()]
			.filter(l => l.decididaEm === null && l.criadaEm < antes)
			.sort((a, b) => ultimaIda(a) - ultimaIda(b) || a.criadaEm.getTime() - b.criadaEm.getTime())
			.slice(0, limite)
			.map(ler)
	}
}
