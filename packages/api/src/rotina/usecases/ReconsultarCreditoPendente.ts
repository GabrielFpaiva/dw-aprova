// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { ResultadoConsulta } from '@credito/enums'
import { INTERVALO_ENTRE_TENTATIVAS_MS, TETO_DE_TENTATIVAS } from '@credito/regras'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConsultaSerasaRepository } from '@credito/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConsultarCredito } from '@credito/usecases'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { Relogio } from '@hub/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AplicarResultadoDeCredito } from '@jornada/usecases'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConsultaCreditoProvider } from '@shared/credito'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/** Por rodada: um bureau que voltou atende a fila em poucas rodadas sem estourar o timeout do pg_net. */
const LIMITE_POR_RODADA = 50

export const ReconsultarCreditoPendenteInputSchema = z.object({})
export const ReconsultarCreditoPendenteOutputSchema = z.object({
	resolvidas: z.number(),
	falhas: z.number(),
	/** Consulta sem cliente com jornada — o cadastro do Hub que caiu depois da consulta. */
	semJornada: z.number(),
})

/**
 * A cada 30 minutos (`pg_cron`, `*\/30 * * * *`): reconsulta os CPFs que ficaram sem resposta do
 * bureau, dentro do teto de tentativas e depois do intervalo (`credito/regras.ts`), e aplica o
 * resultado na jornada. É o que tira da fila o cliente que o bureau fora do ar deixou em
 * `CPF_INFORMADO` — no app e no Hub.
 *
 * Sem bureau configurado, volta na hora com tudo zerado: nenhuma chamada, nenhuma tentativa contada.
 * Tentar contra `ConsultaCreditoNaoConfigurada` só queimaria o teto de CPFs que o bureau, quando
 * chegar, ainda pode responder.
 *
 * Na forma do `RodarLembretes`: um item por vez, e falha de um não para os outros. `somente-leitura`
 * porque quem grava e audita são o `ConsultarCredito` e o `AplicarResultadoDeCredito`.
 */
@injectable()
export class ReconsultarCreditoPendente extends Handler<
	typeof ReconsultarCreditoPendenteInputSchema,
	typeof ReconsultarCreditoPendenteOutputSchema
> {
	readonly name = 'reconsultar_credito_pendente'
	readonly auditoria = 'somente-leitura'
	override readonly sistema = true
	readonly inputSchema = ReconsultarCreditoPendenteInputSchema
	readonly outputSchema = ReconsultarCreditoPendenteOutputSchema

	constructor(
		private readonly consultas: ConsultaSerasaRepository,
		private readonly clientes: ClienteRepository,
		private readonly jornadas: JornadaRepository,
		private readonly consultarCredito: ConsultarCredito,
		private readonly aplicarResultado: AplicarResultadoDeCredito,
		private readonly relogio: Relogio,
		private readonly bureau: ConsultaCreditoProvider,
	) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const contagem = { resolvidas: 0, falhas: 0, semJornada: 0 }
		if (!this.bureau.configurado) return contagem

		const pendentes = await this.consultas.pendentesVencidas(this.relogio.agora(), {
			teto: TETO_DE_TENTATIVAS,
			intervaloMs: INTERVALO_ENTRE_TENTATIVAS_MS,
			limite: LIMITE_POR_RODADA,
		})

		for (const pendente of pendentes) {
			const cpf = pendente.cpf.value
			try {
				const consulta = await this.consultarCredito.execute({ cpf }, ctx)
				if (consulta.resultado === ResultadoConsulta.FALHOU) {
					contagem.falhas += 1
					continue
				}

				const cliente = await this.clientes.findByCpf(cpf)
				const jornada = cliente ? await this.jornadas.findByClienteId(cliente.id.value) : null
				if (!cliente || !jornada) {
					contagem.semJornada += 1
					continue
				}

				await this.aplicarResultado.execute(
					{ clienteId: cliente.id.value, resultado: consulta.resultado, reconsulta: true },
					ctx,
				)
				contagem.resolvidas += 1
			} catch (erro) {
				contagem.falhas += 1
				console.error('credito: falha na reconsulta', { consultaId: pendente.id.value, erro })
			}
		}

		return contagem
	}
}
