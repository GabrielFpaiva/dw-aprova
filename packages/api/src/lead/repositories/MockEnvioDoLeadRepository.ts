import type { EnvioDoLead } from '@lead/entities'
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

	/** O último pela ordem de inserção, que é a ordem dos envios. */
	async ultimoDoLead(leadId: string): Promise<EnvioDoLead | null> {
		return [...this.registros.values()].filter(envio => envio.leadId.value === leadId).at(-1) ?? null
	}
}
