import type { Mensagem } from '@atendimento/entities'
import type { AutorMensagem, Canal } from '@atendimento/enums'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class MensagemRepository {
	/** Grava a mensagem uma vez por `idExterno` (a Meta reentrega o webhook). `false`: já estava gravada. */
	abstract registrar(mensagem: Mensagem, tx?: Transaction): Promise<boolean>

	/** As `limite` últimas da conversa, na ordem em que foram gravadas, da mais antiga para a mais nova. */
	abstract recentes(conversaId: string, limite: number, tx?: Transaction): Promise<Mensagem[]>

	/** A mensagem que já tem este `mid`: o da Send API, o do eco que casou com ela, ou o da própria mensagem. */
	abstract peloMid(
		conversaId: string,
		mid: string,
		tx?: Transaction,
	): Promise<{ id: string; autor: AutorMensagem } | null>

	/** As do bot com `em` entre `de` e `ate` que ainda não casaram com um eco, na ordem em que foram gravadas. */
	abstract doBotSemEco(conversaId: string, de: Date, ate: Date, tx?: Transaction): Promise<Mensagem[]>

	/** Marca a mensagem do bot com o `mid` do eco dela: cada uma casa com um eco só, o primeiro (D-25). */
	abstract casarComEco(id: string, mid: string, tx?: Transaction): Promise<void>

	/** Põe o `message_id` da Send API na mensagem do bot, só se ela ainda não tem um. */
	abstract confirmarEnvio(id: string, mid: string, tx?: Transaction): Promise<void>

	/** Se alguma mensagem do bot guardada nesta conversa contém o `trecho`. */
	abstract botJaDisse(conversaId: string, trecho: string, tx?: Transaction): Promise<boolean>

	/** Apaga as mensagens da conversa mandadas antes de `antesDe` (a guarda da D-9). Devolve quantas saíram. */
	abstract apagarAntesDe(conversaId: string, antesDe: Date, tx?: Transaction): Promise<number>

	/** Apaga as partes que nunca saíram, ou o eco do bot que tinha virado mensagem da equipe. */
	abstract apagar(ids: string[], tx?: Transaction): Promise<void>

	/**
	 * Quantas respostas o bot deu desde `desde`, para o teto de custo: uma resposta é uma sequência de mensagens `BOT`
	 * seguidas (as partes de uma rodada), contada pela primeira delas.
	 */
	abstract respostasDoBotDesde(conversaId: string, desde: Date, tx?: Transaction): Promise<number>

	/** Quantas mensagens as pessoas mandaram nestes canais desde `desde`: o teto do dia do chat (C-8). */
	abstract daPessoaNosCanais(canais: readonly Canal[], desde: Date, tx?: Transaction): Promise<number>

	/**
	 * As conversas do Instagram cuja última mensagem é da pessoa, mandada desde `desde`: a retomada ao subir a API. A do
	 * chat fica de fora: a resposta volta na requisição, e quem esperava por ela já foi embora (C-2).
	 */
	abstract aguardandoResposta(desde: Date, tx?: Transaction): Promise<string[]>

	/** A hora da última mensagem da pessoa, que abre a janela de 24 h da Meta. */
	abstract ultimaDaPessoa(conversaId: string, tx?: Transaction): Promise<Date | null>
}
