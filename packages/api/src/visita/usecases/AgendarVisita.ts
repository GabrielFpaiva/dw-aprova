import { EstadoInteresse } from '@interesse/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { InteresseRepository } from '@interesse/repositories'
import { carregarNoAlcance } from '@interesse/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { Visita } from '@visita/entities'
import { TipoLembrete } from '@visita/enums'
import type { ApplicationErrors } from '@visita/errors'
import { lembretesDevidos, linkDaAgendaDaVisita } from '@visita/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LembreteRepository, VisitaRepository } from '@visita/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const AgendarVisitaInputSchema = z.object({
	interesseId: z.uuid(),
	inicioEm: z.coerce.date(),
	duracaoMinutos: z.coerce.number().int().min(15).max(480).default(60),
	local: z.string().min(3).max(200),
	observacao: z.string().max(500).nullish(),
})

export const AgendarVisitaOutputSchema = z.object({
	id: z.string(),
	inicioEm: z.date(),
	fimEm: z.date(),
	linkDaAgenda: z.string(),
})

/**
 * A tela 26, que abre de dentro do atendimento do interesse.
 *
 * Exige o interesse em `CONTATO_REALIZADO` e chama `avancar()`, que leva a
 * `VISITA_AGENDADA` — um passo na `ORDEM`, sem exceção na regra da entidade. Marcar visita
 * com cliente que ninguém contatou não acontece no mundo real, e aceitar isso obrigaria
 * `avancar()` a pular etapa, que é o que faria a barra de progresso da tela 25 mentir.
 *
 * Não toca no estoque: a unidade segue `DISPONIVEL`. Quem a bloqueia é `IniciarNegociacao`.
 */
@injectable()
export class AgendarVisita extends Handler<
	typeof AgendarVisitaInputSchema,
	typeof AgendarVisitaOutputSchema
> {
	readonly name = 'agendar_visita'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = AgendarVisitaInputSchema
	readonly outputSchema = AgendarVisitaOutputSchema

	constructor(
		private readonly visitas: VisitaRepository,
		private readonly lembretes: LembreteRepository,
		private readonly interesses: InteresseRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			const interesse = await carregarNoAlcance(
				this.interesses,
				input.interesseId,
				ctx.usuario as AuthenticatedUser,
				transaction,
			)

			if (!interesse.estaVivo) {
				throw new BaseError<ApplicationErrors>('INTERESSE_ENCERRADO', {
					id: interesse.id.value,
					estado: interesse.estado,
				})
			}

			/**
			 * `VISITA_AGENDADA` e `UNIDADE_ESCOLHIDA` também agendam sem avançar etapa.
			 * `VISITA_AGENDADA` é a remarcação depois de um cancelamento, e `UNIDADE_ESCOLHIDA`
			 * é o cliente que já escolheu a unidade e volta para visitar de novo antes de
			 * fechar — em ambos não há etapa para onde ir, a etapa correta já é a atual. O
			 * porquê da regra é recusar quem ninguém contatou ainda, e isso não alcança quem
			 * já passou do contato.
			 */
			if (
				interesse.estado !== EstadoInteresse.CONTATO_REALIZADO &&
				interesse.estado !== EstadoInteresse.VISITA_AGENDADA &&
				interesse.estado !== EstadoInteresse.UNIDADE_ESCOLHIDA
			) {
				throw new BaseError<ApplicationErrors>('INTERESSE_SEM_CONTATO', {
					id: interesse.id.value,
					estado: interesse.estado,
				})
			}

			const visita = Visita.criar({
				interesseId: interesse.id.value,
				clienteId: interesse.clienteId.value,
				empreendimentoId: interesse.empreendimentoId?.value ?? null,
				unidadeId: interesse.unidadeId?.value ?? null,
				corretorId: interesse.corretorId?.value ?? null,
				inicioEm: input.inicioEm,
				duracaoMinutos: input.duracaoMinutos,
				local: input.local,
				observacao: input.observacao,
			})

			/**
			 * Quem arbitra duas requisições simultâneas é o índice parcial, não um SELECT
			 * antes: as duas transações leem "não existe" antes de qualquer uma escrever.
			 */
			try {
				await this.visitas.save(visita, transaction)
			} catch (erro) {
				if (ehViolacaoDeUnicidade(erro, CONSTRAINT.VISITA_INTERESSE_VIVA_UNICA)) {
					throw new BaseError<ApplicationErrors>('VISITA_JA_AGENDADA', {
						interesseId: interesse.id.value,
					})
				}
				throw erro
			}

			if (interesse.estado === EstadoInteresse.CONTATO_REALIZADO) {
				interesse.avancar()
				await this.interesses.save(interesse, transaction)
			}

			await this.lembretes.agendar(
				visita.id.value,
				lembretesDevidos(TipoLembrete.CONFIRMACAO, visita.inicioEm),
				transaction,
			)

			await this.auditar(transaction, ctx, {
				entidade: 'visita',
				entidadeId: visita.id.value,
				clienteId: visita.clienteId.value,
				dados: {
					interesseId: visita.interesseId.value,
					...interesse.alvo,
					inicioEm: visita.inicioEm.toISOString(),
				},
			})

			return {
				id: visita.id.value,
				inicioEm: visita.inicioEm,
				fimEm: visita.fimEm,
				linkDaAgenda: linkDaAgendaDaVisita(visita),
			}
		})
	}
}
