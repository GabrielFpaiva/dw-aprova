import type { Usuario } from '@equipe/entities'
import type { ApplicationErrors } from '@equipe/errors'
import { carregaCarteira } from '@equipe/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { CarteiraDoCorretor, type CarteiraMovida, UsuarioRepository } from '@equipe/repositories'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const TransferirCarteiraInputSchema = z.object({
	/** O corretor de origem, pelo caminho (`/equipe/:id/carteira`). */
	id: z.uuid(),
	destinoId: z.uuid(),
})

export const TransferirCarteiraOutputSchema = z.object({
	movidos: z.object({
		clientes: z.number(),
		negociacoes: z.number(),
		interesses: z.number(),
		visitas: z.number(),
		/** O lead da captura de que o corretor era responsável (task 63). */
		leads: z.number(),
	}),
})

/**
 * O destino é corretor ativo e não é a própria origem; a origem é corretor ou gerente (task 118), ativo ou não — é assim
 * que se destrava a carteira de quem saiu antes da fase 2B. Mora aqui, e `DesativarUsuario` a
 * chama, pelo mesmo motivo de `garantirQueNaoEOUltimoGerente`: duas cópias da regra acabam divergindo.
 */
export async function transferirCarteira(
	usuarios: UsuarioRepository,
	carteira: CarteiraDoCorretor,
	origemId: string,
	destinoId: string,
	transaction: Transaction,
	/**
	 * Recusar a carteira vazia, conferida depois da trava (task 26, review da #256): a linha da D03 velha, ou
	 * outro Gerente que já passou, recebia 200 com tudo zero. A desativação não pede: ela já pula a carteira
	 * vazia antes de chamar.
	 */
	opcoes: { recusarVazia?: boolean } = {},
): Promise<{ movidos: CarteiraMovida; origemNome: string; destinoNome: string }> {
	/**
	 * As duas linhas travadas até o fim da transação, sempre na mesma ordem (a do id), para duas
	 * transferências cruzadas não se esperarem em círculo. Sem o lock, a saída ou a troca de papel
	 * do destino, ao mesmo tempo, leria "carteira vazia" e o deixaria inativo com a carteira nova.
	 */
	const travados = new Map<string, Usuario | null>()
	for (const id of [...new Set([origemId, destinoId])].sort()) {
		travados.set(id, await usuarios.findByIdTravado(id, transaction))
	}

	const origem = travados.get(origemId)
	if (!origem) throw new BaseError<ApplicationErrors>('USUARIO_NAO_ENCONTRADO')
	if (!carregaCarteira(origem.papel)) {
		throw new BaseError<ApplicationErrors>('ORIGEM_INVALIDA', { papel: origem.papel })
	}

	const destino = travados.get(destinoId)
	if (!destino) throw new BaseError<ApplicationErrors>('USUARIO_NAO_ENCONTRADO')
	if (destino.papel !== Papel.CORRETOR || !destino.ativo || destino.id.value === origemId) {
		throw new BaseError<ApplicationErrors>('DESTINO_INVALIDO', { papel: destino.papel, ativo: destino.ativo })
	}

	if (opcoes.recusarVazia && (await carteira.tamanho(origemId, transaction)) === 0) {
		throw new BaseError<ApplicationErrors>('CARTEIRA_VAZIA', { origemId })
	}

	const movidos = await carteira.transferir(origemId, destinoId, transaction)
	/** Os nomes vão para a auditoria: a trilha guarda ids, e a A12 precisa dizer de quem e para quem. */
	return { movidos, origemNome: origem.nome, destinoNome: destino.nome }
}

/**
 * Passa a carteira de um corretor a outro (spec do Hub sem admin, "Quando um corretor sai"):
 * clientes, negociações ativas, interesses vivos e visitas agendadas, de uma vez. A negociação
 * mantém o correspondente. Uma transação só, auditoria inclusive — o molde de `RedistribuirProcessos`.
 */
@injectable()
export class TransferirCarteira extends Handler<
	typeof TransferirCarteiraInputSchema,
	typeof TransferirCarteiraOutputSchema
> {
	readonly name = 'transferir_carteira'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.GERENTE] as const
	readonly inputSchema = TransferirCarteiraInputSchema
	readonly outputSchema = TransferirCarteiraOutputSchema

	constructor(
		private readonly usuarioRepository: UsuarioRepository,
		private readonly carteira: CarteiraDoCorretor,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			const { movidos, origemNome, destinoNome } = await transferirCarteira(
				this.usuarioRepository,
				this.carteira,
				input.id,
				input.destinoId,
				transaction,
				{ recusarVazia: true },
			)

			await this.auditar(transaction, ctx, {
				entidade: 'usuario',
				entidadeId: input.id,
				clienteId: null,
				dados: { destinoId: input.destinoId, origemNome, destinoNome, ...movidos },
			})

			return { movidos }
		})
	}
}
