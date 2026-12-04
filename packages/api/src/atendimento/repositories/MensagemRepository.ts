import type { Mensagem } from '@atendimento/entities'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class MensagemRepository {
	/** Grava a mensagem uma vez por `idExterno` (a Meta reentrega o webhook). `false`: já estava gravada. */
	abstract registrar(mensagem: Mensagem, tx?: Transaction): Promise<boolean>

	/** As `limite` últimas da conversa, na ordem em que foram gravadas, da mais antiga para a mais nova. */
	abstract recentes(conversaId: string, limite: number, tx?: Transaction): Promise<Mensagem[]>

	/** Se o bot gravou este texto na conversa com `em` entre `de` e `ate`: é como o eco do bot se reconhece. */
	abstract doBotEntre(
		conversaId: string,
		texto: string,
		de: Date,
		ate: Date,
		tx?: Transaction,
	): Promise<boolean>

	/** Põe o `message_id` da Send API na mensagem do bot, só se ela ainda não tem um. */
	abstract confirmarEnvio(id: string, mid: string, tx?: Transaction): Promise<void>

	/** Apaga as partes que nunca saíram, depois de uma falha no envio. */
	abstract apagar(ids: string[], tx?: Transaction): Promise<void>

	/**
	 * Quantas respostas o bot deu desde `desde`, para o teto de custo: uma resposta é uma sequência de mensagens `BOT`
	 * seguidas (as partes de uma rodada), contada pela primeira delas.
	 */
	abstract respostasDoBotDesde(conversaId: string, desde: Date, tx?: Transaction): Promise<number>

	/** As conversas cuja última mensagem é da pessoa, mandada desde `desde`: a retomada ao subir a API. */
	abstract aguardandoResposta(desde: Date, tx?: Transaction): Promise<string[]>

	/** A hora da última mensagem da pessoa, que abre a janela de 24 h da Meta. */
	abstract ultimaDaPessoa(conversaId: string, tx?: Transaction): Promise<Date | null>
}
