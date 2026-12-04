import type { Mensagem } from '@atendimento/entities'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class MensagemRepository {
	/** Grava a mensagem uma vez por `idExterno` (a Meta reentrega o webhook). `false`: já estava gravada. */
	abstract registrar(mensagem: Mensagem, tx?: Transaction): Promise<boolean>

	/** As `limite` últimas da conversa, na ordem em que foram gravadas, da mais antiga para a mais nova. */
	abstract recentes(conversaId: string, limite: number, tx?: Transaction): Promise<Mensagem[]>
}
