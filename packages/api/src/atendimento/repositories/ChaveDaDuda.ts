import type { Conversa } from '@atendimento/entities'
import { ehDoChat } from '@atendimento/enums'
import { dudaAtende } from '@atendimento/ligado'
import { db } from '@shared/db/drizzle'
import { chaveDaDuda } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'

/** A chave do banco, sem container, como `prazosVigentes`: a aba Duda lê daqui. Sem linha, ligada. */
export async function chaveDaDudaLigada(executor: Transaction | typeof db = db): Promise<boolean> {
	const [linha] = await executor.select({ ligada: chaveDaDuda.ligada }).from(chaveDaDuda)
	return linha?.ligada ?? true
}

/** A chave que a gerente mexe na aba Duda (task 130.5). Só do Direct: o chat tem a dele, `CHAT_LIGADO`. */
export abstract class ChaveDaDuda {
	abstract ligada(tx?: Transaction): Promise<boolean>
	abstract mudar(ligada: boolean, usuarioId: string, tx: Transaction): Promise<void>

	/** Se a Duda pode falar nesta conversa: as variáveis do servidor e, no Direct, a chave da gerente. */
	async atende(conversa: Pick<Conversa, 'canal' | 'anuncioId'>, tx?: Transaction): Promise<boolean> {
		return dudaAtende(conversa) && (ehDoChat(conversa.canal) || (await this.ligada(tx)))
	}
}

@injectable()
export class DrizzleChaveDaDuda extends ChaveDaDuda {
	ligada(tx?: Transaction): Promise<boolean> {
		return chaveDaDudaLigada(tx ?? db)
	}

	async mudar(ligada: boolean, usuarioId: string, tx: Transaction): Promise<void> {
		const valores = { ligada, atualizadaPor: usuarioId, atualizadaEm: new Date() }
		await tx
			.insert(chaveDaDuda)
			.values({ id: 1, ...valores })
			.onConflictDoUpdate({ target: chaveDaDuda.id, set: valores })
	}
}

@injectable()
export class MockChaveDaDuda extends ChaveDaDuda {
	private valor = true

	async ligada(): Promise<boolean> {
		return this.valor
	}

	async mudar(ligada: boolean): Promise<void> {
		this.valor = ligada
	}
}
