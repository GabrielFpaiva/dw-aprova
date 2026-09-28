import type { ApplicationErrors as ClienteErrors } from '@cliente/errors'
import { alcanca, escopoDe } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { InteresseRepository } from '@interesse/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { RegistrarInteresseDoCorretor } from '@interesse/usecases'
import { EstadoJornada } from '@jornada/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { VisitaRepository } from '@visita/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { IniciarNegociacao } from './IniciarNegociacao'

export const AbrirNegociacaoDiretaInputSchema = z.object({
	clienteId: z.uuid(),
	unidadeId: z.uuid(),
})

export const AbrirNegociacaoDiretaOutputSchema = z.object({ id: z.string() })

/**
 * "Abrir negociação" no cliente (B16), decidido no teste de 28/09: o corretor escolhe a unidade e
 * a negociação abre num passo, sem passar pelo funil. Contato e visita são opcionais e não se
 * registram se não aconteceram.
 *
 * Compõe o que já existe, numa transação: o interesse vivo do cliente naquela unidade (ou um novo,
 * pelo `RegistrarInteresseDoCorretor`), a unidade escolhida (`Interesse.escolherUnidade`, o evento
 * deste usecase) e o `IniciarNegociacao`, que bloqueia a unidade e converte o interesse. Se
 * qualquer um recusar, nada fica pela metade.
 *
 * Duas travas (review do Codex na #97):
 * - **crédito:** a jornada esperando o bureau (`CPF_INFORMADO`) ou bloqueada (`BLOQUEADO_CORRETOR`)
 *   não abre, porque pularia a regra do `LiberarContinuacao`. Cliente do Hub sem jornada (bureau
 *   desligado) não tem o que esperar;
 * - **visita:** com visita agendada no interesse, o corretor conclui ou cancela antes, senão ela
 *   seguiria na fila e mandando lembrete depois da negociação.
 */
const CREDITO_PENDENTE: ReadonlySet<EstadoJornada> = new Set([
	EstadoJornada.CPF_INFORMADO,
	EstadoJornada.BLOQUEADO_CORRETOR,
])

@injectable()
export class AbrirNegociacaoDireta extends Handler<
	typeof AbrirNegociacaoDiretaInputSchema,
	typeof AbrirNegociacaoDiretaOutputSchema
> {
	readonly name = 'abrir_negociacao_direta'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = AbrirNegociacaoDiretaInputSchema
	readonly outputSchema = AbrirNegociacaoDiretaOutputSchema

	constructor(
		private readonly clientes: ClienteRepository,
		private readonly interesses: InteresseRepository,
		private readonly jornadas: JornadaRepository,
		private readonly visitas: VisitaRepository,
		private readonly registrarInteresse: RegistrarInteresseDoCorretor,
		private readonly iniciarNegociacao: IniciarNegociacao,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const contexto = { ...ctx, tx }
			const cliente = await this.clientes.findById(input.clienteId, tx)
			if (
				!cliente ||
				!alcanca(escopoDe(ctx.usuario as AuthenticatedUser), cliente.corretorId?.value ?? null)
			) {
				throw new BaseError<ClienteErrors>('CLIENTE_NAO_ENCONTRADO', { id: input.clienteId })
			}

			const jornada = await this.jornadas.findByClienteId(input.clienteId, tx)
			if (jornada && CREDITO_PENDENTE.has(jornada.estado)) {
				throw new BaseError('CREDITO_NAO_LIBERADO', { estado: jornada.estado })
			}

			const vivo = (await this.interesses.findVivosDoCliente(input.clienteId, tx)).find(
				i => i.unidadeId.value === input.unidadeId,
			)
			const visita = vivo ? await this.visitas.findVivaDoInteresse(vivo.id.value, tx) : null
			if (visita) throw new BaseError('VISITA_AGENDADA_EM_ABERTO', { visitaId: visita.id.value })
			const interesseId =
				vivo?.id.value ??
				(
					await this.registrarInteresse.execute(
						{ clienteId: input.clienteId, unidadeId: input.unidadeId },
						contexto,
					)
				).id

			const interesse = await this.interesses.findById(interesseId, tx)
			if (!interesse) throw new BaseError('INTERESSE_NAO_ENCONTRADO', { id: interesseId })
			interesse.escolherUnidade()
			await this.interesses.save(interesse, tx)
			await this.auditar(tx, ctx, {
				entidade: 'interesse',
				entidadeId: interesse.id.value,
				clienteId: input.clienteId,
				dados: { unidadeId: input.unidadeId, estado: interesse.estado },
			})

			return this.iniciarNegociacao.execute({ interesseId }, contexto)
		})
	}
}
