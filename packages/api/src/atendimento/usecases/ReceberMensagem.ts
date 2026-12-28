import { Conversa, Mensagem } from '@atendimento/entities'
import { AutorMensagem, Canal } from '@atendimento/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ChaveDaDuda, ConversaRepository, MensagemRepository } from '@atendimento/repositories'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/**
 * O eco do bot (D-25, decisão do Gabriel em 04/12): pelo `mid`, se ele bate com o `message_id` do envio; senão, pelo mesmo
 * texto numa mensagem do bot de até 2 minutos antes que ainda não teve eco. A doc da Meta não garante que os dois ids são
 * iguais, e o eco pode chegar antes da resposta do envio. A janela se conta pela hora do eco (a da Meta, que a reentrega não
 * muda) e fecha dos dois lados, com 1 minuto para a diferença entre o relógio dela e o nosso.
 */
export const ECO_DO_BOT_ANTES_MS = 2 * 60_000
export const ECO_DO_BOT_DEPOIS_MS = 60_000

const semEspacosAMais = (texto: string) => texto.replace(/\s+/g, ' ').trim()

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
	/** Se o bot deve responder: mensagem nova da pessoa, conversa em que o bot fala e as chaves deixam. A entrega 4 lê. */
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
		private readonly chave: ChaveDaDuda,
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
				responder:
					nova &&
					autor === AutorMensagem.PESSOA &&
					conversa.botFala &&
					(await this.chave.atende(conversa, tx)),
			}
		})
	}

	/**
	 * Duas mensagens da mesma pessoa ao mesmo tempo abrem uma conversa só, e a segunda espera a trava. Se a conversa foi apagada
	 * enquanto esta esperava (a guarda de 12 meses ou a eliminação do titular), abre outra: a mensagem não se perde.
	 */
	private async abrirTravada(contato: string, tx: Transaction): Promise<Conversa> {
		for (let tentativa = 1; tentativa <= 2; tentativa++) {
			await this.conversas.abrirSeAusente(Conversa.abrir({ canal: Canal.INSTAGRAM, contato }), tx)
			const conversa = await this.conversas.findByContatoForUpdate(Canal.INSTAGRAM, contato, tx)
			if (conversa) return conversa
		}
		throw new Error('a conversa aberta nesta transação não foi achada')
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
		const conversaId = conversa.id.value
		// o `mid` conhecido decide primeiro: o eco reentregue da equipe não pode gastar a vez do eco do bot
		const conhecida = await this.mensagens.peloMid(conversaId, input.mid, tx)
		if (conhecida) {
			if (conhecida.autor === AutorMensagem.BOT) await this.mensagens.casarComEco(conhecida.id, input.mid, tx)
			return { autor: conhecida.autor, nova: false }
		}

		const de = new Date(input.em.getTime() - ECO_DO_BOT_ANTES_MS)
		const ate = new Date(input.em.getTime() + ECO_DO_BOT_DEPOIS_MS)
		const texto = semEspacosAMais(input.texto)
		const semEco = await this.mensagens.doBotSemEco(conversaId, de, ate, tx)
		const doBot = semEco.find(m => semEspacosAMais(m.texto) === texto)
		if (doBot) {
			await this.mensagens.casarComEco(doBot.id, input.mid, tx)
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
