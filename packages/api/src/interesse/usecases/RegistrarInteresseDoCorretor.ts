import type { ApplicationErrors as ClienteErrors } from '@cliente/errors'
import { alcanca, escopoDe } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UsuarioRepository } from '@equipe/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EmpreendimentoRepository, UnidadeRepository } from '@estoque/repositories'
import { Interesse } from '@interesse/entities'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { InteresseRepository } from '@interesse/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import {
	ALVO_DO_PEDIDO,
	ehInteresseRepetido,
	MENSAGEM_SEM_ALVO,
	pedidoTemAlvo,
	resolverAlvo,
} from './alvoDoPedido'

export const RegistrarInteresseDoCorretorInputSchema = z
	.object({
		clienteId: z.uuid(),
		...ALVO_DO_PEDIDO,
		observacao: z.string().max(500).nullish(),
	})
	.refine(pedidoTemAlvo, MENSAGEM_SEM_ALVO)

export const RegistrarInteresseDoCorretorOutputSchema = z.object({
	id: z.string(),
})

/**
 * O `Tenho interesse` feito pelo corretor, no Hub (lacuna 3 da spec, fechada em 28/09). O cliente
 * cadastrado no Hub não tem o app aberto, e sem interesse não há negociação.
 *
 * Mesmas regras do `RegistrarInteresse` do app: o empreendimento e a preferência de andar (task 93), o
 * empreendimento publicado (pré-lançamento não se negocia; decisões da supertask de 29/09, item 3), e o
 * índice parcial arbitra o interesse repetido. O que muda é quem fala pelo cliente: o corretor,
 * só na própria carteira. Cliente de outra carteira responde como inexistente. A gerente alcança todos, e o
 * cliente sem corretor para quem ela registra passa a ser dela (task 118).
 */
@injectable()
export class RegistrarInteresseDoCorretor extends Handler<
	typeof RegistrarInteresseDoCorretorInputSchema,
	typeof RegistrarInteresseDoCorretorOutputSchema
> {
	readonly name = 'registrar_interesse_do_corretor'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = RegistrarInteresseDoCorretorInputSchema
	readonly outputSchema = RegistrarInteresseDoCorretorOutputSchema

	constructor(
		private readonly interesses: InteresseRepository,
		private readonly clientes: ClienteRepository,
		private readonly unidades: UnidadeRepository,
		private readonly empreendimentos: EmpreendimentoRepository,
		private readonly usuarios: UsuarioRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser
		const gerente = usuario.papel === Papel.GERENTE

		return this.withTransaction(ctx, async transaction => {
			/**
			 * Quem vai em `corretor_id`, travado antes do cliente (`FOR SHARE`, revisão da task 118): o trigger da carteira
			 * trava essa linha no INSERT do interesse, e a saída de carteira trava o usuário e depois reescreve os clientes
			 * dele. Travar o cliente primeiro fechava o círculo (40P01). É o corretor do cliente, lido sem trava, ou ela;
			 * se uma transferência mudar o dono entre esta leitura e a trava do cliente, o trigger trava o novo depois, como
			 * antes desta correção.
			 */
			const visto = await this.clientes.findById(input.clienteId, transaction)
			await this.usuarios.findByIdCompartilhado(visto?.corretorId?.value ?? usuario.id, transaction)

			/**
			 * A gerente que registra para cliente sem corretor fica com ele (task 118, D-4). A trava vem antes da
			 * releitura: o aceite de um envio ao corretor trava a mesma linha (`AceitarLead`), e quem chega depois lê o
			 * dono que o outro gravou. `FOR NO KEY UPDATE`, como o aceite: o "Agendar visita" pede `KEY SHARE` aqui.
			 */
			if (gerente) await this.clientes.travarSemChave(input.clienteId, transaction)
			const cliente = gerente ? await this.clientes.findById(input.clienteId, transaction) : visto
			if (!cliente || !alcanca(escopoDe(usuario), cliente.corretorId?.value ?? null)) {
				throw new BaseError<ClienteErrors>('CLIENTE_NAO_ENCONTRADO', { id: input.clienteId })
			}

			const alvo = await resolverAlvo(
				input,
				{ empreendimentos: this.empreendimentos, unidades: this.unidades },
				transaction,
			)

			/**
			 * Antes de ler o interesse vivo: o `atribuirCorretorSeVazio` leva junto os interesses vivos e as visitas
			 * agendadas sem dono, e o vivo lido antes seria gravado de volta com o corretor nulo.
			 */
			const assumiu =
				gerente &&
				!cliente.corretorId &&
				(await this.clientes.atribuirCorretorSeVazio(cliente.id.value, usuario.id, transaction))
			const assumido = assumiu ? { clienteAssumido: true as const } : {}

			/**
			 * O cliente já tem interesse vivo neste prédio (task 93): o corretor escolheu outro andar na B10. O
			 * índice parcial recusaria um segundo, e a tela tomava a recusa por sucesso, perdendo o andar novo
			 * (review da #225). O vivo troca de preferência e volta como o registrado.
			 */
			if (alvo.preferenciaAndar !== undefined) {
				const vivoLido = (await this.interesses.findVivosDoCliente(cliente.id.value, transaction)).find(
					i => i.unidadeId === null && i.empreendimentoId?.value === alvo.empreendimentoId,
				)
				const vivo = vivoLido ? await this.interesses.findByIdTravado(vivoLido.id.value, transaction) : null
				if (vivo?.estaVivo) {
					const mudouOAndar = vivo.preferenciaAndar !== alvo.preferenciaAndar
					/**
					 * Nada muda (o mesmo andar, e o cliente já tinha dono): a resposta de antes da #225, que a B10 trata como
					 * sucesso. Sair sem auditoria virava 500 no `Handler` (`AUDITORIA_NAO_REGISTRADA`, revisão da task 118).
					 */
					if (!mudouOAndar && !assumiu) throw new BaseError('INTERESSE_JA_REGISTRADO')
					if (mudouOAndar) {
						vivo.preferir(alvo.preferenciaAndar)
						await this.interesses.save(vivo, transaction)
					}
					// o cliente que passou a ser dela também é escrita desta ação, mesmo sem andar novo (task 118)
					await this.auditar(transaction, ctx, {
						entidade: 'interesse',
						entidadeId: vivo.id.value,
						clienteId: vivo.clienteId.value,
						dados: { ...vivo.alvo, estado: vivo.estado, ...assumido },
					})
					return { id: vivo.id.value }
				}
			}

			const interesse = Interesse.criar({
				...alvo,
				clienteId: cliente.id.value,
				// o corretor do cliente relido depois da trava (#343); sem ele, ela, que acabou de assumi-lo
				corretorId: cliente.corretorId?.value ?? usuario.id,
				observacao: input.observacao ?? null,
			})

			try {
				await this.interesses.save(interesse, transaction)
			} catch (erro) {
				if (ehInteresseRepetido(erro)) throw new BaseError('INTERESSE_JA_REGISTRADO')
				throw erro
			}

			await this.auditar(transaction, ctx, {
				entidade: 'interesse',
				entidadeId: interesse.id.value,
				clienteId: interesse.clienteId.value,
				dados: { ...interesse.alvo, estado: interesse.estado, ...assumido },
			})

			return { id: interesse.id.value }
		})
	}
}
