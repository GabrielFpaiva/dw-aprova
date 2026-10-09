// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { ACOES_DA_NEGOCIACAO_DO_CORRETOR, LeiturasDoHub } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { DetalheDaNegociacaoOutputSchema } from './DetalheDaNegociacao'

export const NegociacaoDoCorretorInputSchema = z.object({ id: z.uuid() })

export const NegociacaoDoCorretorOutputSchema = DetalheDaNegociacaoOutputSchema.extend({
	/** Completo — é a carteira dele — para o WhatsApp. */
	telefone: z.string().nullable(),
	/** Os números das abas Documentos e Visitas, com o filtro da lista de cada uma. */
	contagem: z.object({ documentos: z.number(), visitas: z.number() }),
	/**
	 * "Cadastrar simulação" quando o processo a admite (task 66): a tela só mostra o que está aqui, e
	 * a API de antes (sem o campo) não mostra nada.
	 */
	acoes: z.array(z.enum(ACOES_DA_NEGOCIACAO_DO_CORRETOR)),
	/**
	 * O último aviso de desistência (task 44): a B08 diz que já avisou e o botão vira "Avisar de novo".
	 * `peloLeitor` escolhe entre "Você avisou" e o nome de quem avisou antes de uma troca de carteira.
	 */
	desistenciaAvisada: z.object({ em: z.date(), por: z.string(), peloLeitor: z.boolean() }).nullable(),
})

/**
 * B08 · Corretor — a negociação dele. É a A06 (com o que o correspondente registrou na Caixa e a
 * pendência aberta com o corretor) recortada na carteira, mais o telefone para o WhatsApp.
 *
 * Negociação de outro corretor responde `NEGOCIACAO_NAO_ENCONTRADA`, como o resto do Hub.
 */
@injectable()
export class NegociacaoDoCorretor extends Handler<
	typeof NegociacaoDoCorretorInputSchema,
	typeof NegociacaoDoCorretorOutputSchema
> {
	readonly name = 'hub_negociacao_do_corretor'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = NegociacaoDoCorretorInputSchema
	readonly outputSchema = NegociacaoDoCorretorOutputSchema

	constructor(private readonly leituras: LeiturasDoHub) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const lida = await this.leituras.negociacaoDoCorretor(ctx.usuario!.id, input.id)
		if (!lida) throw new BaseError('NEGOCIACAO_NAO_ENCONTRADA')
		return lida
	}
}
