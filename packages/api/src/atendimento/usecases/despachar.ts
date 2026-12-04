import type { Conversa, Mensagem } from '@atendimento/entities'
import { AutorMensagem } from '@atendimento/enums'
import type { ConversaRepository, InstagramMessenger, MensagemRepository } from '@atendimento/repositories'
import { erroParaOLog } from '@shared/log/erroParaOLog'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'

interface Despacho {
	conversas: ConversaRepository
	mensagens: MensagemRepository
	messenger: InstagramMessenger
	emTransacao: <T>(fn: (tx: Transaction) => Promise<T>) => Promise<T>
	/** Audita a conversa que voltou ao estado de antes do eco. */
	aoCorrigirEco: (conversa: Conversa, tx: Transaction) => Promise<void>
}

/** Quantas mensagens cabem entre as partes e a resposta da Meta, com folga. */
const DEPOIS_DAS_PARTES = 50

const recusada = (erro: unknown) =>
	erro instanceof BaseError && (erro.details as { recusada?: boolean } | undefined)?.recusada === true

/**
 * Manda as partes já gravadas como `BOT`, na ordem, fora da transação, e põe o `message_id` em cada uma. Na falha do envio,
 * as que não saíram são apagadas, para a IA não ler depois como dito o que a pessoa não recebeu: as seguintes, sempre; a
 * que falhou, só se a recusa é certa (com o prazo estourado, ela pode ter saído).
 *
 * `conversa` é a que ficou gravada com as partes. `responderDeNovo`: a pessoa escreveu enquanto um eco do bot fazia a
 * conversa parecer da equipe, e o webhook não a pôs na fila.
 */
export async function despachar(
	deps: Despacho,
	conversa: Conversa,
	partes: Mensagem[],
): Promise<{ responderDeNovo: boolean }> {
	let responderDeNovo = false
	for (const [i, parte] of partes.entries()) {
		let mid: string
		try {
			mid = await deps.messenger.send(conversa.contato, parte.texto)
		} catch (erro) {
			await deps.mensagens.apagar(partes.slice(recusada(erro) ? i : i + 1).map(p => p.id))
			throw erro
		}
		try {
			if (await confirmar(deps, conversa, partes, parte, mid)) responderDeNovo = true
		} catch (erro) {
			// a parte saiu: sem o `message_id`, o eco dela ainda casa pelo texto, e as outras seguem
			console.error(`[atendimento] message_id não gravado\n${erroParaOLog(erro)}`)
		}
	}
	return { responderDeNovo }
}

/**
 * Grava o `message_id`, com a conversa travada contra o eco. Se um eco já chegou com este `mid` e virou `EQUIPE`, porque o
 * texto veio diferente, ele era do bot (D-25, passo 3): sai a mensagem da equipe, a conversa volta ao que era, e o que
 * chegou depois das partes é aplicado de novo. Devolve se sobrou mensagem da pessoa sem rodada.
 */
async function confirmar(
	{ conversas, mensagens, emTransacao, aoCorrigirEco }: Despacho,
	antes: Conversa,
	partes: Mensagem[],
	parte: Mensagem,
	mid: string,
): Promise<boolean> {
	return emTransacao(async tx => {
		const conversa = await conversas.findByContatoForUpdate(antes.canal, antes.contato, tx)
		const eco = await mensagens.peloMid(antes.id.value, mid, tx)
		if (!conversa || eco?.autor !== AutorMensagem.EQUIPE) {
			await mensagens.confirmarEnvio(parte.id, mid, tx)
			return false
		}

		await mensagens.apagar([eco.id], tx)
		await mensagens.confirmarEnvio(parte.id, mid, tx)
		await mensagens.casarComEco(parte.id, mid, tx)

		const ids = new Set(partes.map(p => p.id))
		const recentes = await mensagens.recentes(conversa.id.value, DEPOIS_DAS_PARTES, tx)
		const depois = recentes.slice(recentes.findLastIndex(m => ids.has(m.id)) + 1)
		conversa.ecoEraDoBot(antes)
		for (const m of depois) {
			if (m.autor === AutorMensagem.EQUIPE) conversa.equipeEscreveu(m.em)
			if (m.autor === AutorMensagem.PESSOA) conversa.pessoaEscreveu(m.em)
		}
		await conversas.save(conversa, tx)
		await aoCorrigirEco(conversa, tx)
		return conversa.botFala && depois.at(-1)?.autor === AutorMensagem.PESSOA
	})
}
