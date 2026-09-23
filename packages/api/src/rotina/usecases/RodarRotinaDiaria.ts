// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { Relogio } from '@hub/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { Candidatos, RegrasOperacionais } from '@rotina/repositories'
import { enviarResumoDiario } from '@shared/notificacao/despacho'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EnviarLembreteDeVisita } from './EnviarLembreteDeVisita'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { RecolherAnexoAbandonado } from './RecolherAnexoAbandonado'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SinalizarClienteSemContato } from './SinalizarClienteSemContato'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SinalizarProcessoParado } from './SinalizarProcessoParado'

const DIA_MS = 24 * 60 * 60 * 1000
const HORA_MS = 60 * 60 * 1000

/**
 * Depois de quanto tempo um `ENVIANDO` conta como abandonado.
 *
 * Duas horas é a validade que o Supabase dá ao token da URL assinada de upload — passado o prazo,
 * aquele upload não tem como terminar. O número sai da spec do documento (seção 5), não do gosto
 * de quem escreveu.
 */
const HORAS_ATE_ABANDONO = 2

export const RodarRotinaDiariaInputSchema = z.object({})
export const RodarRotinaDiariaOutputSchema = z.object({
	processosParados: z.number(),
	clientesSemContato: z.number(),
	/** Já sinalizados por outra execução simultânea. */
	pulados: z.number(),
	/** Itens que falharam; os outros seguem, e o erro vai para o log. */
	falhas: z.number(),
	/** Uploads que nunca foram confirmados e saíram de `ENVIANDO`. */
	anexosRecolhidos: z.number(),
	/** Avisos de visita processados — entregues, sem destino ou vencidos. */
	lembretesEnviados: z.number(),
	/** Quantos destinatários receberam o resumo das 8 h. */
	resumos: z.number(),
})

/**
 * A rotina das 8 h (`pg_cron`, `0 11 * * *` UTC): detecta processos parados e clientes sem
 * contato, sinaliza cada um uma vez por parada, recolhe os uploads abandonados, e depois manda o
 * resumo diário — depois, para o resumo já levar o que acabou de ser detectado.
 *
 * `somente-leitura` porque ela mesma não escreve nada do negócio: cada sinal passa por um usecase
 * que audita, e o resumo é entrega de e-mail, como o despacho. Os e-mails `NA_HORA` dos sinais saem
 * no fim desta execução, pela fila de notificações que ela abre.
 *
 * O despacho não é injetado: sem Resend configurado ele não nasce, e a detecção — que não depende
 * de e-mail — tem de rodar mesmo assim. O resumo, então, fica para a próxima rodada.
 */
@injectable()
export class RodarRotinaDiaria extends Handler<
	typeof RodarRotinaDiariaInputSchema,
	typeof RodarRotinaDiariaOutputSchema
> {
	readonly name = 'rodar_rotina_diaria'
	readonly auditoria = 'somente-leitura'
	override readonly sistema = true
	readonly inputSchema = RodarRotinaDiariaInputSchema
	readonly outputSchema = RodarRotinaDiariaOutputSchema

	constructor(
		private readonly regras: RegrasOperacionais,
		private readonly candidatos: Candidatos,
		private readonly relogio: Relogio,
		private readonly sinalizarProcesso: SinalizarProcessoParado,
		private readonly sinalizarCliente: SinalizarClienteSemContato,
		private readonly recolherAnexo: RecolherAnexoAbandonado,
		private readonly enviarLembrete: EnviarLembreteDeVisita,
	) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const agora = this.relogio.agora()
		const prazos = await this.regras.prazos()
		const contagem = {
			processosParados: 0,
			clientesSemContato: 0,
			anexosRecolhidos: 0,
			lembretesEnviados: 0,
			pulados: 0,
			falhas: 0,
		}
		const diasDesde = (desde: Date) => Math.floor((agora.getTime() - desde.getTime()) / DIA_MS)

		const processos = await this.candidatos.processosParados(
			new Date(agora.getTime() - prazos.processoParadoDias * DIA_MS),
		)
		for (const p of processos) {
			const resultado = await this.tentar(() =>
				this.sinalizarProcesso.execute(
					{ processoId: p.processoId, clienteId: p.clienteId, desde: p.desde, dias: diasDesde(p.desde) },
					ctx,
				),
			)
			if (resultado === 'ok') contagem.processosParados += 1
			else contagem[resultado] += 1
		}

		const clientes = await this.candidatos.clientesSemContato(
			new Date(agora.getTime() - prazos.clienteSemContatoDias * DIA_MS),
		)
		for (const c of clientes) {
			const resultado = await this.tentar(() =>
				this.sinalizarCliente.execute(
					{ clienteId: c.clienteId, desde: c.desde, dias: diasDesde(c.desde) },
					ctx,
				),
			)
			if (resultado === 'ok') contagem.clientesSemContato += 1
			else contagem[resultado] += 1
		}

		const anexos = await this.candidatos.anexosAbandonados(
			new Date(agora.getTime() - HORAS_ATE_ABANDONO * HORA_MS),
		)
		for (const a of anexos) {
			const resultado = await this.tentar(() =>
				this.recolherAnexo.execute(
					{
						documentoId: a.documentoId,
						clienteId: a.clienteId,
						enviadoEm: a.enviadoEm,
						horas: Math.floor((agora.getTime() - a.enviadoEm.getTime()) / HORA_MS),
					},
					ctx,
				),
			)
			if (resultado === 'ok') contagem.anexosRecolhidos += 1
			else contagem[resultado] += 1
		}

		/**
		 * Os avisos de visita saem por último entre as varreduras e antes do resumo, pelo mesmo
		 * motivo dos sinais: o resumo das 8 h deve levar o que esta execução acabou de fechar.
		 */
		const lembretes = await this.candidatos.lembretesDevidos(agora)
		for (const l of lembretes) {
			const resultado = await this.tentar(() =>
				this.enviarLembrete.execute(
					{
						lembreteId: l.lembreteId,
						visitaId: l.visitaId,
						clienteId: l.clienteId,
						tipo: l.tipo as 'CONFIRMACAO',
						inicioEm: l.inicioEm,
						atrasoHoras: Math.floor((agora.getTime() - l.enviarEm.getTime()) / HORA_MS),
					},
					ctx,
				),
			)
			if (resultado === 'ok') contagem.lembretesEnviados += 1
			else contagem[resultado] += 1
		}

		const resumos = await enviarResumoDiario()
		return { ...contagem, resumos }
	}

	/** Um item que falha não impede os outros: `JA_SINALIZADO` é pulado, o resto vai ao log. */
	private async tentar(sinalizar: () => Promise<unknown>): Promise<'ok' | 'pulados' | 'falhas'> {
		try {
			await sinalizar()
			return 'ok'
		} catch (erro) {
			if (erro instanceof BaseError && erro.code === 'JA_SINALIZADO') return 'pulados'
			console.error('rotina diária: falha ao sinalizar', { erro })
			return 'falhas'
		}
	}
}
