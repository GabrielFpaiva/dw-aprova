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
import { EstadoJornada } from '@jornada/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AplicarResultadoDeCredito } from '@jornada/usecases'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConsultaCreditoProvider } from '@shared/credito'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { codigoDoErro } from '@titular/objects'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/**
 * Por rodada: um bureau que voltou atende a fila em poucas rodadas. O lote não cabe nos 30 s do
 * pg_net (migration 0030): 50 × 8 s de teto por consulta passa longe. Nem precisa caber: o
 * resultado do pg_net é ignorado, e a API termina o lote mesmo depois que ele desistiu de esperar.
 */
const LIMITE_POR_RODADA = 50

export const ReconsultarCreditoPendenteInputSchema = z.object({})
export const ReconsultarCreditoPendenteOutputSchema = z.object({
	resolvidas: z.number(),
	falhas: z.number(),
	/**
	 * Consulta sem cliente com jornada — o cadastro do Hub que caiu depois da consulta, ou o cliente
	 * do Hub criado sem bureau configurado. Não vai ao bureau.
	 */
	semJornada: z.number(),
	/**
	 * Jornada que já saiu de `CPF_INFORMADO` (não vai ao bureau), ou resposta que chegou quando outro
	 * caminho já tinha movido a jornada (`aplicado: false`).
	 */
	semEfeito: z.number(),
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
 * Cliente e jornada são lidos **antes** do bureau: CPF sem jornada, ou com jornada que já andou,
 * não tem onde aplicar a resposta, e consultá-lo seria pagar por nada.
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
		const contagem = { resolvidas: 0, falhas: 0, semJornada: 0, semEfeito: 0 }
		if (!this.bureau.configurado) return contagem

		const pendentes = await this.consultas.pendentesVencidas(this.relogio.agora(), {
			teto: TETO_DE_TENTATIVAS,
			intervaloMs: INTERVALO_ENTRE_TENTATIVAS_MS,
			limite: LIMITE_POR_RODADA,
		})

		for (const pendente of pendentes) {
			const cpf = pendente.cpf.value
			try {
				const cliente = await this.clientes.findByCpf(cpf)
				const jornada = cliente ? await this.jornadas.findByClienteId(cliente.id.value) : null
				if (!cliente || !jornada) {
					contagem.semJornada += 1
					continue
				}
				if (jornada.estado !== EstadoJornada.CPF_INFORMADO) {
					contagem.semEfeito += 1
					continue
				}

				const consulta = await this.consultarCredito.execute({ cpf }, ctx)
				if (consulta.resultado === ResultadoConsulta.FALHOU) {
					contagem.falhas += 1
					continue
				}

				// A jornada pode ter andado entre a leitura acima e agora: só conta o que aplicou.
				const { aplicado } = await this.aplicarResultado.execute(
					{
						clienteId: cliente.id.value,
						resultado: consulta.resultado,
						reconsulta: true,
						// quem declarou a autorização responde pela liberação do lead do Hub (task 18)
						responsavelId: pendente.autorId,
					},
					ctx,
				)
				if (aplicado) contagem.resolvidas += 1
				else contagem.semEfeito += 1
			} catch (erro) {
				contagem.falhas += 1
				// Só o código: o `DrizzleQueryError` leva o CPF nos parâmetros da query, e log não é
				// lugar de dado pessoal.
				console.error('credito: falha na reconsulta', {
					consultaId: pendente.id.value,
					codigo: codigoDoErro(erro),
				})
			}
		}

		return contagem
	}
}
