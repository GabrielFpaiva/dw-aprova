import { EnvioDoLead } from '@lead/entities'
import { injectable } from 'tsyringe-neo'
import { EnvioDoLeadRepository } from './EnvioDoLeadRepository'

@injectable()
export class MockEnvioDoLeadRepository extends EnvioDoLeadRepository {
	private readonly registros = new Map<string, EnvioDoLead>()

	async insert(envio: EnvioDoLead): Promise<void> {
		this.registros.set(envio.id.value, envio)
	}

	async save(envio: EnvioDoLead): Promise<void> {
		this.registros.set(envio.id.value, envio)
	}

	async findById(id: string): Promise<EnvioDoLead | null> {
		return this.registros.get(id) ?? null
	}

	async passarAoLead(deLeadId: string, paraLeadId: string): Promise<number> {
		let passaram = 0
		for (const [id, envio] of this.registros) {
			if (envio.leadId.value !== deLeadId) continue
			this.registros.set(
				id,
				EnvioDoLead.restore({
					id,
					leadId: paraLeadId,
					corretorId: envio.corretorId.value,
					enviadoPor: envio.enviadoPor?.value ?? null,
					enviadaEm: envio.enviadaEm,
					expiraEm: envio.expiraEm,
					aceitaEm: envio.aceitaEm,
					recusadaEm: envio.recusadaEm,
				}),
			)
			passaram += 1
		}
		return passaram
	}

	/** A ordem de inserção faz as vezes da `ordem` do banco. */
	async retiradoPelaGerente(envio: EnvioDoLead): Promise<boolean> {
		if (!envio.automatico || envio.aceitaEm || envio.recusadaEm) return false
		const doLead = [...this.registros.values()].filter(e => e.leadId.value === envio.leadId.value)
		const depois = doLead.slice(doLead.findIndex(e => e.id.value === envio.id.value) + 1)
		return depois.some(e => !e.automatico && e.enviadaEm.getTime() <= envio.expiraEm.getTime())
	}

	/** O último pela ordem de inserção, que é a ordem dos envios. */
	async ultimoDoLead(leadId: string): Promise<EnvioDoLead | null> {
		return [...this.registros.values()].filter(envio => envio.leadId.value === leadId).at(-1) ?? null
	}
}
