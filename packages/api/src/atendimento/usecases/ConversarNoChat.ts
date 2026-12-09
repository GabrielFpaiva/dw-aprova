import { createHash, randomBytes } from 'node:crypto'
import { Conversa, Mensagem } from '@atendimento/entities'
import { AutorMensagem, CANAIS_DO_CHAT, type Canal } from '@atendimento/enums'
import type { ApplicationErrors } from '@atendimento/errors'
import { chatLigado } from '@atendimento/ligado'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConversaRepository, MensagemRepository } from '@atendimento/repositories'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { Responder } from './Responder'

const UM_DIA_MS = 24 * 60 * 60 * 1000
const MENSAGENS_POR_DIA_PADRAO = 300

/** O teto do dia, somando site e app (C-8). Zero vale: fecha a IA sem esconder a janela. */
const mensagensPorDia = (): number => {
	const lido = process.env.CHAT_MENSAGENS_POR_DIA?.trim()
	return lido && /^\d+$/.test(lido) ? Number(lido) : MENSAGENS_POR_DIA_PADRAO
}

export const ConversarNoChatInputSchema = z.object({
	canal: z.enum(CANAIS_DO_CHAT),
	/** A que a primeira resposta devolveu: 32 bytes sorteados, em base64url. */
	sessao: z
		.string()
		.regex(/^[A-Za-z0-9_-]{43}$/)
		.optional(),
	texto: z.string().trim().min(1).max(1000),
})

export const ConversarNoChatOutputSchema = z.object({
	sessao: z.string(),
	/** Vazia se a pessoa mandou outra mensagem enquanto a IA pensava: a resposta vem nela. */
	respostas: z.array(z.string()),
	whatsapp: z.boolean(),
})

/**
 * Uma mensagem no chat do site ou do app (spec `2026-12-08-duda-no-site-e-no-app-design.md`): grava, roda a Duda e devolve a
 * resposta na mesma requisição.
 *
 * A pessoa é anônima, e a sessão é a única prova de que a conversa é dela: o banco guarda só o SHA-256 (C-6), e nenhuma
 * rota lê a conversa.
 *
 * shortcut: o teto do dia é lido sem trava, e mensagens simultâneas passam dele por algumas. É teto de custo, não de regra.
 */
@injectable()
export class ConversarNoChat extends Handler<
	typeof ConversarNoChatInputSchema,
	typeof ConversarNoChatOutputSchema
> {
	readonly name = 'conversar_no_chat'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = ConversarNoChatInputSchema
	readonly outputSchema = ConversarNoChatOutputSchema

	constructor(
		private readonly conversas: ConversaRepository,
		private readonly mensagens: MensagemRepository,
		private readonly responder: Responder,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		if (!chatLigado()) throw new BaseError<ApplicationErrors>('CHAT_DESLIGADO')
		const desde = new Date(Date.now() - UM_DIA_MS)
		if ((await this.mensagens.daPessoaNosCanais(CANAIS_DO_CHAT, desde)) >= mensagensPorDia()) {
			console.error('[atendimento] o chat passou do teto de mensagens do dia (CHAT_MENSAGENS_POR_DIA)')
			// erro, e não resposta: acima do teto nada é gravado, nem na auditoria. A tela mostra o WhatsApp
			throw new BaseError<ApplicationErrors>('CHAT_NO_LIMITE')
		}

		const sessao = input.sessao ?? randomBytes(32).toString('base64url')
		const conversaId = await this.withTransaction(ctx, async tx => {
			const conversa = await this.abrirTravada(input.canal, sessao, tx)
			conversa.pessoaEscreveu(new Date())
			await this.mensagens.registrar(
				Mensagem.criar({
					conversaId: conversa.id.value,
					autor: AutorMensagem.PESSOA,
					texto: input.texto,
				}),
				tx,
			)
			await this.conversas.save(conversa, tx)
			await this.auditar(tx, ctx, {
				entidade: 'conversa',
				entidadeId: conversa.id.value,
				clienteId: null,
				dados: { canal: input.canal, estado: conversa.estado },
			})
			return conversa.id.value
		})

		// sem o usuário de quem chamou: a Duda age como o sistema, também para quem está logado no app
		const { chat } = await this.responder.execute({ conversaId })
		return { sessao, respostas: chat?.respostas ?? [], whatsapp: chat?.whatsapp ?? false }
	}

	/** Como no `ReceberMensagem`: se a guarda apagou a conversa enquanto esta esperava a trava, abre outra. */
	private async abrirTravada(canal: Canal, sessao: string, tx: Transaction): Promise<Conversa> {
		const contato = createHash('sha256').update(sessao).digest('hex')
		for (let tentativa = 1; tentativa <= 2; tentativa++) {
			await this.conversas.abrirSeAusente(Conversa.abrir({ canal, contato }), tx)
			const conversa = await this.conversas.findByContatoForUpdate(canal, contato, tx)
			if (conversa) return conversa
		}
		throw new Error('a conversa aberta nesta transação não foi achada')
	}
}
