import {
	Anotacao,
	caracteres,
	normalizarTexto,
	PAPEIS_QUE_ANOTAM,
	TEXTO_DA_ANOTACAO,
} from '@anotacao/entities'
import type { ApplicationErrors } from '@anotacao/errors'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { AnotacaoRepository } from '@anotacao/repositories'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { NegociacaoRepository } from '@negociacao/repositories'
import { carregarNegociacaoNoAlcance } from '@negociacao/usecases/AvancarEtapa'
import type { AuthenticatedUser } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const AnotarEtapaInputSchema = z.object({
	id: z.uuid(),
	/**
	 * O mesmo limite da entidade, do `CHECK` e do diálogo do Hub, contado depois da mesma normalização
	 * (`normalizarTexto`): contado no texto cru, o que passa de 140 só por espaços no meio voltava
	 * ENTRADA_INVALIDA, e o diálogo o aceitava (review do Codex na #179).
	 */
	texto: z
		.string()
		.transform(normalizarTexto)
		.pipe(z.string().min(TEXTO_DA_ANOTACAO.minimo).max(TEXTO_DA_ANOTACAO.maximo)),
})

export const AnotarEtapaOutputSchema = z.object({ id: z.string(), em: z.date() })

/**
 * `POST /negociacoes/:id/anotacoes` — a "etapa personalizada" da decisão 9 (task 67): o corretor ou
 * o correspondente escreve uma linha na linha do tempo da negociação. Não mexe na negociação: a
 * etapa oficial segue a mesma, e nenhuma é pulada ou concluída por aqui.
 *
 * O alcance é o de `carregarNegociacaoNoAlcance`: o corretor, na carteira dele; o correspondente, na
 * negociação atribuída a ele. Fora disso, 404. O Gerente lê as anotações nas leituras da negociação,
 * e não escreve (decisão 11 do Hub sem admin).
 *
 * A negociação é lida com trava: um cancelamento simultâneo termina antes, e a anotação vê a
 * negociação já encerrada, em vez de entrar depois do fim.
 *
 * A auditoria guarda o id e o tamanho do texto, não o texto: é texto livre sobre o cliente, e fica
 * só na tabela, como a observação do lead (#169).
 */
@injectable()
export class AnotarEtapa extends Handler<typeof AnotarEtapaInputSchema, typeof AnotarEtapaOutputSchema> {
	readonly name = 'anotar_etapa'
	readonly auditoria = 'registra'
	override readonly papeis = PAPEIS_QUE_ANOTAM
	readonly inputSchema = AnotarEtapaInputSchema
	readonly outputSchema = AnotarEtapaOutputSchema

	constructor(
		private readonly negociacoes: NegociacaoRepository,
		private readonly anotacoes: AnotacaoRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser
		return this.withTransaction(ctx, async transaction => {
			const negociacao = await carregarNegociacaoNoAlcance(
				this.negociacoes,
				input.id,
				usuario,
				transaction,
				true,
			)
			if (!negociacao.estaAtiva) {
				throw new BaseError<ApplicationErrors>('NEGOCIACAO_ENCERRADA', { etapa: negociacao.etapa })
			}

			const anotacao = Anotacao.criar({
				negociacaoId: negociacao.id.value,
				texto: input.texto,
				autorId: usuario.id,
				autorPapel: usuario.papel,
			})
			await this.anotacoes.save(anotacao, transaction)

			await this.auditar(transaction, ctx, {
				entidade: 'negociacao',
				entidadeId: negociacao.id.value,
				clienteId: negociacao.clienteId.value,
				dados: { anotacaoId: anotacao.id.value, caracteres: caracteres(anotacao.texto) },
			})

			return { id: anotacao.id.value, em: anotacao.em }
		})
	}
}
