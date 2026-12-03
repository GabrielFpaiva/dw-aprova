import { Conversa, Mensagem } from '@atendimento/entities'
import { AutorMensagem, Canal } from '@atendimento/enums'
import { atendimentoLigado } from '@atendimento/ligado'
import type {
	// biome-ignore lint/style/useImportType: o tsyringe-neo injeta pelo tipo do construtor (emitDecoratorMetadata)
	ConversaRepository,
	// biome-ignore lint/style/useImportType: o tsyringe-neo injeta pelo tipo do construtor (emitDecoratorMetadata)
	MensagemRepository,
} from '@atendimento/repositories'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/**
 * O eco do bot se reconhece pelo texto: nem o `app_id` no eco nem o `message_id` da Send API igual ao `mid` do eco estão
 * confirmados (Farol, 03/12). A janela se conta pela hora do eco (a da Meta, que a reentrega não muda), fechada dos dois
 * lados: o eco atrasado da equipe não casa com uma mensagem do bot gravada depois dele.
 */
export const ECO_DO_BOT_ANTES_MS = 5 * 60_000
export const ECO_DO_BOT_DEPOIS_MS = 60_000

export const ReceberMensagemInputSchema = z.object({
	contato: z.string().min(1),
	mid: z.string().min(1),
	texto: z.string().min(1),
	em: z.date(),
	eco: z.boolean(),
	anuncio: z.object({ id: z.string(), titulo: z.string().nullable() }).nullable(),
})

export const ReceberMensagemOutputSchema = z.object({
	conversaId: z.string(),
	/** Se o bot deve responder: mensagem nova da pessoa, conversa em que o bot fala e a chave ligada. A entrega 4 lê. */
	responder: z.boolean(),
})

/** Uma mensagem do webhook do Instagram, gravada uma vez só pelo `mid`. Sem sessão: quem chama é a rota assinada. */
@injectable()
export class ReceberMensagem extends Handler<
	typeof ReceberMensagemInputSchema,
	typeof ReceberMensagemOutputSchema
> {
	readonly name = 'receber_mensagem'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = ReceberMensagemInputSchema
	readonly outputSchema = ReceberMensagemOutputSchema

	constructor(
		private readonly conversas: ConversaRepository,
		private readonly mensagens: MensagemRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const conversa = await this.abrirTravada(input.contato, tx)
			const { autor, nova } = input.eco
				? await this.eco(conversa, input, tx)
				: await this.daPessoa(conversa, input, tx)
			if (nova) await this.conversas.save(conversa, tx)

			await this.auditar(tx, ctx, {
				entidade: 'conversa',
				entidadeId: conversa.id.value,
				clienteId: null,
				dados: { autor, nova, estado: conversa.estado },
			})
			return {
				conversaId: conversa.id.value,
				responder: nova && autor === AutorMensagem.PESSOA && conversa.botFala && atendimentoLigado(),
			}
		})
	}

	/** Duas mensagens da mesma pessoa ao mesmo tempo abrem uma conversa só, e a segunda espera a trava. */
	private async abrirTravada(contato: string, tx: Transaction): Promise<Conversa> {
		await this.conversas.abrirSeAusente(Conversa.abrir({ canal: Canal.INSTAGRAM, contato }), tx)
		const conversa = await this.conversas.findByContatoForUpdate(Canal.INSTAGRAM, contato, tx)
		if (!conversa) throw new Error('a conversa aberta nesta transação não foi achada')
		return conversa
	}

	private async daPessoa(conversa: Conversa, input: this['input'], tx: Transaction) {
		const nova = await this.registrar(conversa, input, AutorMensagem.PESSOA, tx)
		if (nova) {
			if (input.anuncio) conversa.veioDoAnuncio(input.anuncio.id, input.anuncio.titulo)
			conversa.pessoaEscreveu(input.em)
		}
		return { autor: AutorMensagem.PESSOA, nova }
	}

	private async eco(conversa: Conversa, input: this['input'], tx: Transaction) {
		const de = new Date(input.em.getTime() - ECO_DO_BOT_ANTES_MS)
		const ate = new Date(input.em.getTime() + ECO_DO_BOT_DEPOIS_MS)
		if (await this.mensagens.doBotEntre(conversa.id.value, input.texto, de, ate, tx)) {
			return { autor: AutorMensagem.BOT, nova: false }
		}
		const nova = await this.registrar(conversa, input, AutorMensagem.EQUIPE, tx)
		if (nova) conversa.equipeEscreveu(input.em)
		return { autor: AutorMensagem.EQUIPE, nova }
	}

	private registrar(conversa: Conversa, input: this['input'], autor: AutorMensagem, tx: Transaction) {
		const mensagem = Mensagem.criar({
			conversaId: conversa.id.value,
			autor,
			texto: input.texto,
			idExterno: input.mid,
			em: input.em,
		})
		return this.mensagens.registrar(mensagem, tx)
	}
}
