import type { ApplicationErrors as ClienteErrors } from '@cliente/errors'
import { alcanca, escopoDe } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UsuarioRepository } from '@equipe/repositories'
import type { PreferenciaAndar } from '@estoque/enums'
import type { Interesse } from '@interesse/entities'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { InteresseRepository } from '@interesse/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import {
	ALVO_DO_PEDIDO,
	MENSAGEM_SEM_ALVO,
	pedidoTemAlvo,
	RegistrarInteresseDoCorretor,
} from '@interesse/usecases'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import type { ApplicationErrors } from '@negociacao/errors'
import { exigirCreditoLiberado } from '@negociacao/objects'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProvaDeVidaProvider } from '@shared/provaDeVida'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { VisitaRepository } from '@visita/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { IniciarNegociacao } from './IniciarNegociacao'

export const AbrirNegociacaoDiretaInputSchema = z
	.object({
		clienteId: z.uuid(),
		/** O empreendimento e a preferência de andar (task 93); a unidade é o pedido do site de antes. */
		...ALVO_DO_PEDIDO,
		/**
		 * O único interesse vivo que a B16 leu (106.4, review da #332): com ele, a abertura confere que ele ainda é o
		 * único vivo, com o empreendimento e o andar do pedido. A B10 e o site de antes não mandam.
		 */
		interesseId: z.uuid().optional(),
	})
	.refine(pedidoTemAlvo, MENSAGEM_SEM_ALVO)

export const AbrirNegociacaoDiretaOutputSchema = z.object({ id: z.string() })

/**
 * "Abrir negociação" no cliente (B16), decidido no teste de 28/09: o corretor escolhe a unidade e
 * a negociação abre num passo, sem passar pelo funil. Contato e visita são opcionais e não se
 * registram se não aconteceram.
 *
 * Compõe o que já existe, numa transação: o interesse vivo do cliente naquela unidade (ou um novo,
 * pelo `RegistrarInteresseDoCorretor`; com o `interesseId` da B16, o único vivo que ela leu, conferido, e nunca
 * um novo), a unidade escolhida (`Interesse.escolherUnidade`, o evento
 * deste usecase) e o `IniciarNegociacao`, que bloqueia a unidade e converte o interesse. Se
 * qualquer um recusar, nada fica pela metade.
 *
 * Duas travas (review do Codex na #97):
 * - **crédito:** `exigirCreditoLiberado`, a mesma trava do `IniciarNegociacao`;
 * - **visita:** com visita agendada no interesse, o corretor conclui ou cancela antes, senão ela
 *   seguiria na fila e mandando lembrete depois da negociação.
 */

@injectable()
export class AbrirNegociacaoDireta extends Handler<
	typeof AbrirNegociacaoDiretaInputSchema,
	typeof AbrirNegociacaoDiretaOutputSchema
> {
	readonly name = 'abrir_negociacao_direta'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = AbrirNegociacaoDiretaInputSchema
	readonly outputSchema = AbrirNegociacaoDiretaOutputSchema

	constructor(
		private readonly clientes: ClienteRepository,
		private readonly interesses: InteresseRepository,
		private readonly jornadas: JornadaRepository,
		private readonly visitas: VisitaRepository,
		private readonly registrarInteresse: RegistrarInteresseDoCorretor,
		private readonly iniciarNegociacao: IniciarNegociacao,
		private readonly provaDeVida: ProvaDeVidaProvider,
		private readonly usuarios: UsuarioRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const contexto = { ...ctx, tx }
			const exigirNoAlcance = async () => {
				const cliente = await this.clientes.findById(input.clienteId, tx)
				if (
					!cliente ||
					!alcanca(escopoDe(ctx.usuario as AuthenticatedUser), cliente.corretorId?.value ?? null)
				) {
					throw new BaseError<ClienteErrors>('CLIENTE_NAO_ENCONTRADO', { id: input.clienteId })
				}
				return cliente
			}
			const visto = await exigirNoAlcance()

			/**
			 * Quem vai em `corretor_id`, travado antes do cliente (`FOR SHARE`, revisão da task 118): a trava de crédito logo
			 * abaixo pega o cliente, e o trigger da carteira trava essa linha no INSERT do interesse e da negociação que
			 * este usecase compõe. A saída de carteira trava o usuário e depois reescreve os clientes dele; travar o usuário
			 * só no INSERT fechava o círculo (40P01). O corretor do cliente, lido sem trava, ou quem chama (a gerente que o
			 * assume). Se uma transferência mudar o dono entre esta leitura e a trava do cliente, o trigger trava o novo
			 * depois, como antes desta correção.
			 */
			await this.usuarios.findByIdCompartilhado(
				visto.corretorId?.value ?? (ctx.usuario as AuthenticatedUser).id,
				tx,
			)

			// Antes de registrar o interesse: o `IniciarNegociacao` recusaria depois, com a transação desfeita.
			await exigirCreditoLiberado(
				this.clientes,
				this.jornadas,
				input.clienteId,
				tx,
				this.provaDeVida.configurado,
			)
			/**
			 * Relido com o cliente travado: a leitura de cima é de antes de esperar a trava, e o aceite de um envio
			 * (task 63) que confirmou nesse meio deu o cliente a outro corretor (review da #189).
			 */
			await exigirNoAlcance()

			/**
			 * O interesse vivo no mesmo alvo: no mesmo empreendimento sem unidade (task 93; um só, pelo índice), ou
			 * na mesma unidade, no pedido de antes. Com o `interesseId` da B16, é ele, conferido.
			 */
			const novo = input.empreendimentoId !== undefined && input.preferenciaAndar !== undefined
			const vivo =
				input.interesseId === undefined
					? await this.vivoNoAlvo(input, novo, tx)
					: await this.interesseVivoUnico(input.interesseId, input, tx)
			const visita = vivo ? await this.visitas.findVivaDoInteresse(vivo.id.value, tx) : null
			if (visita) throw new BaseError('VISITA_AGENDADA_EM_ABERTO', { visitaId: visita.id.value })
			const interesseId =
				vivo?.id.value ??
				(
					await this.registrarInteresse.execute(
						novo
							? {
									clienteId: input.clienteId,
									empreendimentoId: input.empreendimentoId,
									preferenciaAndar: input.preferenciaAndar,
								}
							: { clienteId: input.clienteId, unidadeId: input.unidadeId },
						contexto,
					)
				).id

			const interesse = vivo ?? (await this.interesses.findByIdTravado(interesseId, tx))
			if (!interesse) throw new BaseError('INTERESSE_NAO_ENCONTRADO', { id: interesseId })
			// O vivo reaproveitado leva a preferência pedida agora, e não a de quando nasceu (review da #223).
			if (novo && interesse.preferenciaAndar !== input.preferenciaAndar) {
				interesse.preferir(input.preferenciaAndar as PreferenciaAndar)
			}
			interesse.escolherUnidade()
			await this.interesses.save(interesse, tx)
			await this.auditar(tx, ctx, {
				entidade: 'interesse',
				entidadeId: interesse.id.value,
				clienteId: input.clienteId,
				dados: { ...interesse.alvo, estado: interesse.estado },
			})

			return this.iniciarNegociacao.execute({ interesseId }, contexto)
		})
	}

	/** O interesse vivo no alvo do pedido, travado antes de conferir a visita: um agendamento em outra aba espera. */
	private async vivoNoAlvo(input: this['input'], novo: boolean, tx: Transaction): Promise<Interesse | null> {
		const vivoLido = (await this.interesses.findVivosDoCliente(input.clienteId, tx)).find(i =>
			novo
				? i.unidadeId === null && i.empreendimentoId?.value === input.empreendimentoId
				: i.unidadeId?.value === input.unidadeId,
		)
		return vivoLido ? this.interesses.findByIdTravado(vivoLido.id.value, tx) : null
	}

	/**
	 * O único interesse vivo que a B16 leu (106.4, review da #332), travado e conferido: ainda vivo, ainda o único
	 * vivo do cliente, sem unidade, com o empreendimento e o andar do pedido. Senão, `INTERESSE_MUDOU`: outra aba
	 * registrou, encerrou ou mudou um interesse depois da leitura, e abrir pelo pedido velho abriria um imóvel que o
	 * cliente não quer mais. Travado antes de contar os vivos: quem mexe nele em outra aba espera este commit.
	 */
	private async interesseVivoUnico(
		interesseId: string,
		input: this['input'],
		tx: Transaction,
	): Promise<Interesse> {
		const interesse = await this.interesses.findByIdTravado(interesseId, tx)
		const vivos = await this.interesses.findVivosDoCliente(input.clienteId, tx)
		const confere =
			interesse?.estaVivo &&
			vivos.length === 1 &&
			vivos[0]?.id.value === interesseId &&
			interesse.unidadeId === null &&
			interesse.empreendimentoId?.value === input.empreendimentoId &&
			interesse.preferenciaAndar === input.preferenciaAndar
		if (!confere) throw new BaseError<ApplicationErrors>('INTERESSE_MUDOU', { interesseId })
		return interesse
	}
}
