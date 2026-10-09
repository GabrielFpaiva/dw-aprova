// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { Relogio } from '@hub/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { Candidatos } from '@rotina/repositories'
import { erroParaOLog } from '@shared/log/erroParaOLog'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LembreteRepository } from '@visita/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EnviarLembreteDeVisita } from './EnviarLembreteDeVisita'

const HORA_MS = 60 * 60 * 1000

/**
 * Quanto tempo uma reivindicação vale antes de outra execução poder retomá-la.
 *
 * Quinze minutos: mais que o intervalo do cron (10) para duas rodadas normais não disputarem a
 * mesma linha, e mais que o tempo de um envio para não retomar quem ainda está trabalhando. O
 * que passa disso é processo que caiu.
 */
const PRAZO_DA_REIVINDICACAO_MS = 15 * 60_000

export const RodarLembretesInputSchema = z.object({})
export const RodarLembretesOutputSchema = z.object({
	enviados: z.number(),
	/** Levados por outra execução, ou de visita cancelada no meio do caminho. */
	pulados: z.number(),
	falhas: z.number(),
})

/**
 * A cada 10 minutos (`pg_cron`, `*\/10 * * * *`): entrega os avisos de visita que venceram.
 *
 * **Por que não vive na rotina diária.** Ela roda `0 11 * * *`, uma vez por dia. Um aviso de
 * confirmação criado às 8h05 esperaria quase 24 horas e chegaria depois do corte de seis horas
 * do próprio consumidor — ou seja, nunca sairia. O lembrete de 2 h antes seria descartado quase
 * sempre, porque a hora dele raramente cai às 8 h. Aviso com hora marcada precisa de consumidor
 * com frequência compatível; o reenvio de e-mail já tinha percebido isso e roda a cada 15.
 *
 * Dez minutos, e não quinze, porque o menor intervalo da fila é o de 2 h e vale ter folga contra
 * uma execução que demore.
 *
 * `somente-leitura`: quem audita é o `EnviarLembreteDeVisita`, um evento por aviso.
 */
@injectable()
export class RodarLembretes extends Handler<
	typeof RodarLembretesInputSchema,
	typeof RodarLembretesOutputSchema
> {
	readonly name = 'rodar_lembretes'
	readonly auditoria = 'somente-leitura'
	override readonly sistema = true
	readonly inputSchema = RodarLembretesInputSchema
	readonly outputSchema = RodarLembretesOutputSchema

	constructor(
		private readonly candidatos: Candidatos,
		private readonly relogio: Relogio,
		private readonly lembretes: LembreteRepository,
		private readonly enviar: EnviarLembreteDeVisita,
	) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const agora = this.relogio.agora()
		const contagem = { enviados: 0, pulados: 0, falhas: 0 }

		const limiteDaReivindicacao = new Date(agora.getTime() - PRAZO_DA_REIVINDICACAO_MS)

		for (const l of await this.candidatos.lembretesDevidos(agora, limiteDaReivindicacao)) {
			/**
			 * A reivindicação mora aqui, e não no usecase que envia, porque aquele declara
			 * `auditoria = 'registra'`: um caminho que sai sem gravar evento — perdeu a corrida —
			 * estouraria `AUDITORIA_NAO_REGISTRADA` e viraria falha em vez de pulado.
			 */
			if (!(await this.lembretes.reivindicar(l.lembreteId, agora, limiteDaReivindicacao))) {
				contagem.pulados += 1
				continue
			}

			try {
				await this.enviar.execute(
					{
						lembreteId: l.lembreteId,
						visitaId: l.visitaId,
						clienteId: l.clienteId,
						tipo: l.tipo as 'CONFIRMACAO',
						inicioEm: l.inicioEm,
						motivo: l.motivo,
						atrasoHoras: Math.floor((agora.getTime() - l.enviarEm.getTime()) / HORA_MS),
					},
					ctx,
				)

				contagem.enviados += 1
			} catch (erro) {
				contagem.falhas += 1
				console.error('lembretes: falha ao entregar', { lembreteId: l.lembreteId, erro: erroParaOLog(erro) })
			}
		}

		return contagem
	}
}
