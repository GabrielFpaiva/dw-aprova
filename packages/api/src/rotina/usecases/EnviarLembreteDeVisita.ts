// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DispositivoRepository } from '@dispositivo/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EmailProvider } from '@shared/email'
import { erroParaOLog } from '@shared/log/erroParaOLog'
import { emailDoLembrete } from '@shared/notificacao'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PushProvider } from '@shared/push'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LembreteRepository } from '@visita/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/**
 * Depois de quanto tempo um aviso vencido deixa de valer a pena.
 *
 * Seis horas porque o menor intervalo da fila é o de 2 h antes da visita: passado esse tempo,
 * "sua visita é daqui a pouco" chega depois da hora e informa errado. Aviso atrasado é pior
 * que aviso nenhum — quem recebe acha que se enganou de dia.
 */
const MAXIMO_DE_ATRASO_HORAS = 6

const FUSO = 'America/Fortaleza'

/** Para onde o toque no push web leva: a Minha compra do app. O FCM exige URL absoluta. */
const linkDaMinhaCompra = () => `${process.env.APP_URL ?? 'https://dw-aprova-app.vercel.app'}/minha-compra`

/**
 * O e-mail de aviso só sai com `LEMBRETE_POR_EMAIL=true`; ausente ou outro valor, desligado. Lido a cada
 * execução, como o `appDoClienteAberto`, para ligar no Render sem novo deploy e para o teste trocar.
 */
export function lembretePorEmailLigado(ambiente: Record<string, string | undefined> = process.env): boolean {
	return ambiente.LEMBRETE_POR_EMAIL === 'true'
}

const DesfechoDoEmail = z.enum(['ENVIADO', 'SEM_EMAIL', 'EMAIL_INVALIDO', 'NAO_PRECISOU', 'DESLIGADO'])
type DesfechoDoEmail = z.infer<typeof DesfechoDoEmail>

export const EnviarLembreteDeVisitaInputSchema = z.object({
	lembreteId: z.uuid(),
	visitaId: z.uuid(),
	clienteId: z.uuid(),
	tipo: z.enum(['CONFIRMACAO', 'LEMBRETE_24H', 'LEMBRETE_2H', 'AVISO_ALTERACAO', 'AVISO_CANCELAMENTO']),
	inicioEm: z.coerce.date(),
	atrasoHoras: z.number().int().min(0),
	/** O que a equipe escreveu ao cancelar. É o que o cliente lê no aviso. */
	motivo: z.string().nullable().default(null),
})

export const EnviarLembreteDeVisitaOutputSchema = z.object({
	aparelhos: z.number(),
	entregues: z.number(),
	/** Fechado sem enviar porque venceu há tempo demais. */
	atrasado: z.boolean(),
	/** O que houve com o e-mail de quem não recebeu push. */
	email: DesfechoDoEmail,
})

function quando(inicioEm: Date): string {
	return inicioEm.toLocaleString('pt-BR', {
		timeZone: FUSO,
		day: '2-digit',
		month: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
	})
}

/**
 * O texto de cada aviso. Fala com o cliente, então não usa palavra de escritório: nada de
 * "interesse", "etapa" ou "unidade" — quem recebe está esperando ver um apartamento.
 */
function texto(tipo: string, inicioEm: Date, motivo: string | null): { titulo: string; corpo: string } {
	switch (tipo) {
		case 'CONFIRMACAO':
			return { titulo: 'Visita marcada', corpo: `Sua visita ficou para ${quando(inicioEm)}.` }
		case 'LEMBRETE_24H':
			return { titulo: 'Sua visita é amanhã', corpo: `Amanhã, ${quando(inicioEm)}. Até lá!` }
		case 'LEMBRETE_2H':
			return { titulo: 'Sua visita é daqui a pouco', corpo: `Hoje, ${quando(inicioEm)}.` }
		case 'AVISO_ALTERACAO':
			return { titulo: 'Sua visita mudou de horário', corpo: `Agora é ${quando(inicioEm)}.` }
		default:
			/**
			 * O motivo não é enfeite: `CancelarVisita` o exige justamente porque é o que o cliente
			 * lê aqui. Sem ele o aviso vira "sua visita foi cancelada" e nada depois — que é o que
			 * o docstring de lá diz para não acontecer.
			 */
			return {
				titulo: 'Sua visita foi cancelada',
				corpo: motivo
					? `${motivo} Fale com seu corretor para remarcar.`
					: 'Fale com seu corretor para remarcar.',
			}
	}
}

/**
 * Entrega um aviso de visita nos aparelhos do cliente.
 *
 * **Chega aqui já reivindicado.** Quem toma a linha é o `RodarLembretes`, antes de chamar este
 * usecase, e por dois motivos. O primeiro é de corrida: push não tem desfazer, então a linha
 * precisa ser tomada antes do efeito externo. O segundo é do `Handler`: `auditoria = 'registra'`
 * exige que toda execução grave um evento, e um caminho que sai sem fazer nada — porque outra
 * execução levou o aviso — estouraria `AUDITORIA_NAO_REGISTRADA` e seria contado como falha.
 * Reivindicar fora mantém este usecase com um caminho só, que sempre audita.
 *
 * **Desfechos:**
 *
 * - alguém recebeu, ou não havia mais ninguém para receber (todos os tokens mortos, ou o
 *   cliente sem aparelho nenhum) — a linha fica `ENVIADO`;
 * - todos os envios falharam por motivo temporário — a linha **volta para `PENDENTE`** e o
 *   erro sobe, para a rodada seguinte tentar de novo;
 * - o aviso venceu há mais de {@link MAXIMO_DE_ATRASO_HORAS} — fecha sem enviar.
 *
 * **Quem não recebeu push recebe e-mail, com `LEMBRETE_POR_EMAIL=true`.** Sem aparelho, ou com todos
 * mortos, o aviso vai para o e-mail do cliente (`porEmail`). Sem a chave, sem e-mail ou com endereço
 * inválido, a linha fecha como enviada, e isso é de propósito: deixá-la pendente encheria a fila de
 * avisos que nunca sairiam. A auditoria guarda `aparelhos`, `entregues` e `email`, então dá para separar
 * depois o que foi entregue do que não tinha destino.
 *
 * **O push sai fora da transação.** Segurar uma aberta durante chamada de rede prende conexão
 * do pool pelo tempo do terceiro.
 */
@injectable()
export class EnviarLembreteDeVisita extends Handler<
	typeof EnviarLembreteDeVisitaInputSchema,
	typeof EnviarLembreteDeVisitaOutputSchema
> {
	readonly name = 'enviar_lembrete_de_visita'
	readonly auditoria = 'registra'
	override readonly sistema = true
	readonly inputSchema = EnviarLembreteDeVisitaInputSchema
	readonly outputSchema = EnviarLembreteDeVisitaOutputSchema

	constructor(
		private readonly dispositivos: DispositivoRepository,
		private readonly lembretes: LembreteRepository,
		private readonly push: PushProvider,
		private readonly clientes: ClienteRepository,
		private readonly emails: EmailProvider,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const atrasado = input.atrasoHoras > MAXIMO_DE_ATRASO_HORAS
		const aparelhos = atrasado ? [] : await this.dispositivos.doCliente(input.clienteId)
		let entregues = 0
		let falhasTemporarias = 0

		const aviso = texto(input.tipo, input.inicioEm, input.motivo)
		const { titulo, corpo } = aviso

		if (!atrasado && aparelhos.length > 0) {
			for (const aparelho of aparelhos) {
				try {
					const resultado = await this.push.enviar({
						token: aparelho.token,
						titulo,
						corpo,
						dados: { visitaId: input.visitaId, tipo: input.tipo },
						validoAte: input.inicioEm,
						link: linkDaMinhaCompra(),
					})

					if (resultado === 'TOKEN_MORTO') await this.dispositivos.descartar(aparelho.token)
					else entregues += 1
				} catch (erro) {
					falhasTemporarias += 1
					console.error('lembrete de visita: falha no push', {
						lembreteId: input.lembreteId,
						erro: erroParaOLog(erro),
					})
				}
			}
		}

		/** Só sobrou falha temporária: devolve o aviso à fila e deixa a rotina contar a falha. */
		if (falhasTemporarias > 0 && entregues === 0) {
			await this.lembretes.devolverParaFila(input.lembreteId)
			throw new Error(`lembrete ${input.lembreteId}: ${falhasTemporarias} envio(s) falharam`)
		}

		const email: DesfechoDoEmail =
			atrasado || entregues > 0 ? 'NAO_PRECISOU' : await this.porEmail(input, aviso)

		return this.withTransaction(ctx, async tx => {
			await this.lembretes.concluir(input.lembreteId, new Date(), tx)
			await this.auditar(tx, ctx, {
				entidade: 'visita',
				entidadeId: input.visitaId,
				clienteId: input.clienteId,
				dados: { tipo: input.tipo, aparelhos: aparelhos.length, entregues, atrasado, email },
			})

			return { aparelhos: aparelhos.length, entregues, atrasado, email }
		})
	}

	/**
	 * Ninguém recebeu o push: o cliente não tinha aparelho, ou todos estavam mortos. Só chega aqui sem
	 * falha temporária de push, que volta para a fila antes, senão o push da rodada seguinte daria os dois.
	 * O e-mail sai fora da transação, como o push.
	 */
	private async porEmail(
		input: this['input'],
		aviso: { titulo: string; corpo: string },
	): Promise<DesfechoDoEmail> {
		if (!lembretePorEmailLigado()) return 'DESLIGADO'

		const para = (await this.clientes.findById(input.clienteId))?.email
		if (!para) return 'SEM_EMAIL'

		try {
			await this.emails.enviar(emailDoLembrete(para, aviso, input.lembreteId))
			return 'ENVIADO'
		} catch (erro) {
			/** Endereço que o provedor nunca vai aceitar: voltar para a fila só repetiria o erro até as 6 h. */
			if (erro instanceof BaseError && erro.code === 'DESTINATARIO_INVALIDO') return 'EMAIL_INVALIDO'

			await this.lembretes.devolverParaFila(input.lembreteId)
			throw erro
		}
	}
}
