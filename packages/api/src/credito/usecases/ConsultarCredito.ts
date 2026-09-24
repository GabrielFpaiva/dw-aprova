import { ConsultaSerasa } from '@credito/entities'
import { ResultadoConsulta } from '@credito/enums'
import { JANELA_DE_REUSO_DIAS, LIMITE_DA_CONSULTA_MS } from '@credito/regras'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConsultaSerasaRepository } from '@credito/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { Relogio } from '@hub/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConsultaCreditoProvider, ehFalhaDoBureau } from '@shared/credito'
import { CPFSchema } from '@shared/objects'
import type { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { comLimite, TempoEsgotado } from '@shared/utils/comLimite'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ConsultarCreditoInputSchema = z.object({
	cpf: CPFSchema,
	/** Só do Hub: o corretor confirmou a autorização de quem estava na frente dele. O app não manda. */
	consentimento: z.literal(true).optional(),
})

export const ConsultarCreditoOutputSchema = z.object({
	consultaId: z.string(),
	resultado: z.enum(ResultadoConsulta),
	/** Para quem chamou, reusar e consultar são indistinguíveis; o campo é para a auditoria e os testes. */
	reusada: z.boolean(),
})

/**
 * Consulta o bureau, grava e devolve. Não conhece jornada nem lead: quem aplica o resultado é
 * `AplicarResultadoDeCredito`.
 *
 * - **Reuso:** consulta respondida do mesmo CPF dentro da janela volta sem ir ao bureau, que cobra
 *   por chamada. `FALHOU` nunca é reusada.
 * - **Falha não lança:** bureau fora do ar ou lento vira linha `FALHOU`, e a rotina reconsulta.
 *   Erro de programação sobe.
 * - **Uma decisão por CPF de cada vez:** a chamada de rede fica fora da transação, e dentro dela,
 *   nesta ordem: trava o CPF (`travarCpf`, que vale até o commit, mesmo sem linha nenhuma); havendo
 *   `FALHOU`, a resposta vira mais uma tentativa daquela linha; senão, se outra requisição resolveu
 *   o CPF enquanto esperávamos o bureau, devolve a dela como reuso e descarta a nossa; senão grava
 *   consulta nova. Sem a trava, duas falhas simultâneas abriam duas `FALHOU`, e uma falha podia
 *   nascer ao lado da `LIBERADO` que a outra acabara de gravar. O índice único parcial em
 *   `consulta_serasa` é a última linha de defesa.
 * - **Fora da transação de quem chama:** a chamada de rede acontece antes, e a gravação é uma
 *   transação curta própria. Quem chama não passa `tx`. A linha sobrevive se o cadastro falhar
 *   depois — o bureau cobrou, e a consulta fica reusável.
 *
 * `publico` porque não tem rota: é chamado pelo Hub (sessão), pelo app (token de cliente) e pela
 * rotina (sistema), e quem autoriza é cada um deles, como no `IniciarJornada`.
 */
@injectable()
export class ConsultarCredito extends Handler<
	typeof ConsultarCreditoInputSchema,
	typeof ConsultarCreditoOutputSchema
> {
	readonly name = 'consultar_credito'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = ConsultarCreditoInputSchema
	readonly outputSchema = ConsultarCreditoOutputSchema

	/** Mutável para o teste do teto de tempo, como `DespachoDeNotificacoes.limiteDoEnvioMs`. */
	limiteMs = LIMITE_DA_CONSULTA_MS

	constructor(
		private readonly consultas: ConsultaSerasaRepository,
		private readonly bureau: ConsultaCreditoProvider,
		private readonly relogio: Relogio,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const agora = this.relogio.agora()

		const valida = await this.consultas.findValida(input.cpf, agora, ctx.tx)
		if (valida) {
			await this.withTransaction(ctx, tx => this.registrar(tx, ctx, valida, true))
			return { consultaId: valida.id.value, resultado: valida.resultado, reusada: true }
		}

		const resposta = await this.perguntarAoBureau(input.cpf)
		const tentativa = { ...resposta, em: agora, janelaDias: JANELA_DE_REUSO_DIAS }

		return this.withTransaction(ctx, async tx => {
			await this.consultas.travarCpf(input.cpf, tx)

			const pendente = await this.consultas.findPendente(input.cpf, tx)
			if (pendente) {
				pendente.registrarTentativa(tentativa)
				return this.gravar(tx, ctx, pendente)
			}

			const resolvida = await this.consultas.findValida(input.cpf, agora, tx)
			if (resolvida) {
				await this.registrar(tx, ctx, resolvida, true)
				return { consultaId: resolvida.id.value, resultado: resolvida.resultado, reusada: true }
			}

			return this.gravar(
				tx,
				ctx,
				ConsultaSerasa.registrar({
					cpf: input.cpf,
					...tentativa,
					autorId: ctx.usuario?.id ?? null,
					consentimento: input.consentimento ?? null,
				}),
			)
		})
	}

	private async gravar(
		tx: Transaction,
		ctx: ExecutionContext,
		consulta: ConsultaSerasa,
	): Promise<this['output']> {
		await this.consultas.save(consulta, tx)
		await this.registrar(tx, ctx, consulta, false)
		return { consultaId: consulta.id.value, resultado: consulta.resultado, reusada: false }
	}

	private async perguntarAoBureau(
		cpf: string,
	): Promise<{ resultado: ResultadoConsulta; erro: string | null }> {
		try {
			const veredito = await comLimite(this.bureau.consultar(cpf), this.limiteMs)
			return { resultado: ResultadoConsulta[veredito], erro: null }
		} catch (erro) {
			if (!ehFalhaDoBureau(erro)) throw erro
			// Só o código: a mensagem do bureau pode repetir o CPF.
			const codigo = erro instanceof TempoEsgotado ? 'SEM_RESPOSTA' : String((erro as BaseError).code)
			return { resultado: ResultadoConsulta.FALHOU, erro: codigo }
		}
	}

	private registrar(
		tx: Transaction,
		ctx: ExecutionContext,
		consulta: ConsultaSerasa,
		reusada: boolean,
	): Promise<void> {
		return this.auditar(tx, ctx, {
			entidade: 'consulta_serasa',
			entidadeId: consulta.id.value,
			clienteId: null,
			dados: { resultado: consulta.resultado, reusada, tentativas: consulta.tentativas },
		})
	}
}
