import { Convite } from '@equipe/entities'
import { injectable } from 'tsyringe-neo'
import { ConviteRepository } from './ConviteRepository'

/** Copia pelo mesmo motivo do `MockUsuarioRepository`: referência guardada esconde o que não foi salvo. */
const copiar = (convite: Convite): Convite =>
	Convite.restore({
		id: convite.id.value,
		nome: convite.nome,
		email: convite.email,
		papel: convite.papel,
		tokenHash: convite.tokenHash,
		expiraEm: convite.expiraEm,
		aceitoEm: convite.aceitoEm,
		criadoPor: convite.criadoPor.value,
	})

@injectable()
export class MockConviteRepository extends ConviteRepository {
	private readonly registros = new Map<string, Convite>()

	async findByTokenHash(tokenHash: string): Promise<Convite | null> {
		for (const convite of this.registros.values()) {
			if (convite.tokenHash === tokenHash) return copiar(convite)
		}
		return null
	}

	async findPendentePorEmail(email: string): Promise<Convite | null> {
		for (const convite of this.registros.values()) {
			if (convite.email === email && convite.aceitoEm === null) return copiar(convite)
		}
		return null
	}

	async insert(convite: Convite): Promise<void> {
		this.registros.set(convite.id.value, copiar(convite))
	}

	async save(convite: Convite): Promise<void> {
		this.registros.set(convite.id.value, copiar(convite))
	}
}
