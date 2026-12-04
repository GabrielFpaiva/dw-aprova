import type { Mensagem } from '@atendimento/entities'
import type { InstagramMessenger, MensagemRepository } from '@atendimento/repositories'
import { BaseError } from '@shared/types/BaseError'

const recusada = (erro: unknown) =>
	erro instanceof BaseError && (erro.details as { recusada?: boolean } | undefined)?.recusada === true

/**
 * Manda as partes já gravadas como `BOT`, na ordem, fora da transação, e põe o `message_id` em cada uma. Na falha, as que
 * não saíram são apagadas, para a IA não ler depois como dito o que a pessoa não recebeu: as seguintes, sempre; a que
 * falhou, só se a recusa é certa (com o prazo estourado, ela pode ter saído).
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
			await deps.mensagens.apagar(partes.slice(recusada(erro) ? i : i + 1).map(p => p.id))
			throw erro
		}
	}
}
