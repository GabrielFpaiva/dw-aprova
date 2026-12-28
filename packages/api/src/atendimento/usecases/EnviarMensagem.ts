import { Mensagem } from '@atendimento/entities'
import { AutorMensagem } from '@atendimento/enums'
import type { ApplicationErrors } from '@atendimento/errors'
import { atendimentoLigado } from '@atendimento/ligado'
import { partesDaMensagem } from '@atendimento/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import {
	ChaveDaDuda,
	ConversaRepository,
	InstagramMessenger,
	MensagemRepository,
} from '@atendimento/repositories'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { despachar } from './despachar'

/** A janela da Meta: 24 h desde a última mensagem da pessoa (nota "Duda Meta"). */
export const JANELA_DA_META_MS = 24 * 60 * 60 * 1000

export const EnviarMensagemInputSchema = z.object({
	conversaId: z.uuid(),
	texto: z.string().trim().min(1),
})

export const EnviarMensagemOutputSchema = z.object({ enviadas: z.number().int() })

const recusar = (code: ApplicationErrors): never => {
	throw new BaseError<ApplicationErrors>(code)
}

/**
 * A resposta do bot no Direct. `publico` porque quem chama é o próprio processo da API, sem sessão: por isso ele manda DM
 * como a DW para quem tiver o id da conversa, e **nunca entra em rota** (há teste que confere).
 *
 * As partes são gravadas como `BOT` antes de sair, sem `mid`: o eco que chegar antes do fim do envio se reconhece pelo
 * texto (`ReceberMensagem`). A rede fica fora da transação.
 *
 * shortcut: só a janela de 24 h; a de 7 dias de quem vem do anúncio fica de fora, porque o bot responde em segundos.
 * Entra quando a entrega 4 tiver algo que espere mais que 24 h.
 */
@injectable()
export class EnviarMensagem extends Handler<
	typeof EnviarMensagemInputSchema,
	typeof EnviarMensagemOutputSchema
> {
	readonly name = 'enviar_mensagem'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = EnviarMensagemInputSchema
	readonly outputSchema = EnviarMensagemOutputSchema

	constructor(
		private readonly conversas: ConversaRepository,
		private readonly mensagens: MensagemRepository,
		private readonly messenger: InstagramMessenger,
		private readonly chave: ChaveDaDuda,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		// com a transação de quem chama, o envio sairia antes do commit dela, e um rollback apagaria o que já foi à pessoa
		if (ctx.tx) recusar('ENVIO_DENTRO_DE_TRANSACAO')
		if (!atendimentoLigado() || !(await this.chave.ligada())) recusar('ATENDIMENTO_DESLIGADO')

		const { conversa, partes } = await this.withTransaction(ctx, async tx => {
			const lida = await this.conversas.findById(input.conversaId, tx)
			const conversa = lida && (await this.conversas.findByContatoForUpdate(lida.canal, lida.contato, tx))
			if (!conversa) return recusar('CONVERSA_NAO_ENCONTRADA')
			if (!conversa.botFala) recusar('BOT_CALADO')
			const ultima = await this.mensagens.ultimaDaPessoa(conversa.id.value, tx)
			if (!ultima || Date.now() - ultima.getTime() > JANELA_DA_META_MS) recusar('FORA_DA_JANELA')

			const partes = partesDaMensagem(input.texto).map(texto =>
				Mensagem.criar({ conversaId: conversa.id.value, autor: AutorMensagem.BOT, texto }),
			)
			for (const parte of partes) await this.mensagens.registrar(parte, tx)
			await this.auditar(tx, ctx, {
				entidade: 'conversa',
				entidadeId: conversa.id.value,
				clienteId: null,
				dados: { partes: partes.length },
			})
			return { conversa, partes }
		})

		await despachar(
			{
				conversas: this.conversas,
				mensagens: this.mensagens,
				messenger: this.messenger,
				emTransacao: fn => this.withTransaction(ctx, fn),
				aoCorrigirEco: (corrigida, tx) =>
					this.auditar(tx, ctx, {
						entidade: 'conversa',
						entidadeId: corrigida.id.value,
						clienteId: null,
						dados: { partes: partes.length, ecoCorrigido: true },
					}),
			},
			conversa,
			partes,
		)
		return { enviadas: partes.length }
	}
}
