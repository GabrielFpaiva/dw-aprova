// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { ACOES_DA_NEGOCIACAO_DO_CORRETOR, LeiturasDoHub } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { ProcessoDoCorrespondenteOutputSchema } from './ProcessoDoCorrespondente'

export const SimulacaoDoCorretorInputSchema = z.object({ id: z.uuid() })

export const SimulacaoDoCorretorOutputSchema = z.object({
	processo: z.object({
		id: z.string(),
		/** A B08 para onde o corretor volta depois de salvar. */
		negociacaoId: z.string(),
		cliente: z.string(),
		protocolo: z.string().nullable(),
		unidade: z.string(),
	}),
	acoes: z.array(z.enum(ACOES_DA_NEGOCIACAO_DO_CORRETOR)),
	limiteDeArquivoMb: z.number(),
	/** As "Simulações anteriores" da C04, do mesmo jeito que a C02 as lê. */
	simulacoes: ProcessoDoCorrespondenteOutputSchema.shape.simulacoes,
})

/**
 * C04 · Cadastrar simulação, aberta pelo corretor (task 66, decisão 8 da reunião de 29/09): ele simula
 * na carteira dele, com as mesmas regras do correspondente, e as escritas são as mesmas rotas
 * (`/processos-caixa/:id/simulacoes…`). Esta leitura é o recorte da C02 que a C04 mostra, mais a
 * negociação: a C02 é do correspondente, e a análise de crédito não entra no alcance do corretor.
 *
 * Processo de outra carteira é 404, como o inexistente: dizer "não é seu" contaria que ele existe.
 */
@injectable()
export class SimulacaoDoCorretor extends Handler<
	typeof SimulacaoDoCorretorInputSchema,
	typeof SimulacaoDoCorretorOutputSchema
> {
	readonly name = 'hub_simulacao_do_corretor'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = SimulacaoDoCorretorInputSchema
	readonly outputSchema = SimulacaoDoCorretorOutputSchema

	constructor(private readonly leituras: LeiturasDoHub) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const lida = await this.leituras.simulacaoDoCorretor(
			input.id,
			ctx.usuario!.papel === Papel.CORRETOR ? ctx.usuario!.id : undefined,
		)
		if (!lida) throw new BaseError('PROCESSO_NAO_ENCONTRADO', { id: input.id })
		return lida
	}
}
