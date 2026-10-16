import { SessaoDoApp, type SessaoProps } from '@identificacao/entities'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { SessaoRepository } from './SessaoRepository'

@injectable()
export class MockSessaoRepository extends SessaoRepository {
	private readonly linhas = new Map<string, SessaoProps>()

	async save(sessao: SessaoDoApp, _tx?: Transaction): Promise<void> {
		this.linhas.set(sessao.id.value, sessao.props())
	}

	async findByRefreshHashForUpdate(hash: string, _tx: Transaction): Promise<SessaoDoApp | null> {
		const p = [...this.linhas.values()].find(l => l.refreshHash === hash)
		return p ? SessaoDoApp.restore({ ...p }) : null
	}

	async findByIdForUpdate(id: string, _tx: Transaction): Promise<SessaoDoApp | null> {
		const p = this.linhas.get(id)
		return p ? SessaoDoApp.restore({ ...p }) : null
	}

	async apagarVencidasDoCliente(clienteId: string, agora: Date, _tx?: Transaction): Promise<number> {
		let n = 0
		for (const [id, p] of this.linhas)
			if (p.clienteId === clienteId && p.expiraEm < agora) {
				this.linhas.delete(id)
				n++
			}
		return n
	}

	async revogarDoCliente(clienteId: string, agora: Date, _tx?: Transaction): Promise<number> {
		let n = 0
		for (const [id, p] of this.linhas)
			if (p.clienteId === clienteId && p.revogadaEm === null) {
				this.linhas.set(id, { ...p, revogadaEm: agora })
				n++
			}
		return n
	}
}
