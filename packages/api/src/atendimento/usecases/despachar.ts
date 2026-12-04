import type { Mensagem } from '@atendimento/entities'
import type { InstagramMessenger, MensagemRepository } from '@atendimento/repositories'

/**
 * Manda as partes já gravadas como `BOT`, na ordem, fora da transação, e põe o `message_id` em cada uma. Se uma falha, ela
 * fica (com o prazo estourado, pode ter saído) e as seguintes, que nunca saíram, são apagadas.
 */
export async function despachar(
	deps: { mensagens: MensagemRepository; messenger: InstagramMessenger },
	contato: string,
	partes: Mensagem[],
): Promise<void> {
	for (const [i, parte] of partes.entries()) {
		try {
			await deps.mensagens.confirmarEnvio(parte.id, await deps.messenger.send(contato, parte.texto))
		} catch (erro) {
			await deps.mensagens.apagar(partes.slice(i + 1).map(p => p.id))
			throw erro
		}
	}
}
