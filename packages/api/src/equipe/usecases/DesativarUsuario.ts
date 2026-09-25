import type { Usuario } from '@equipe/entities'
import type { ApplicationErrors } from '@equipe/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { CarteiraDoCorretor, UsuarioRepository } from '@equipe/repositories'
import { Papel } from '@shared/auth'
import { BooleanoSchema } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { transferirCarteira } from './TransferirCarteira'

export const DesativarUsuarioInputSchema = z.object({
	id: z.uuid(),
	/** Um endpoint só para os dois sentidos: a tela A11 tem um interruptor, não dois botões. */
	ativo: BooleanoSchema,
	/**
	 * Para quem vai a carteira do corretor que sai (fase 2B). Obrigatório quando ele ainda atende
	 * alguém: nenhuma carteira fica presa a uma conta inativa.
	 */
	destinoId: z.uuid().optional(),
})

export const DesativarUsuarioOutputSchema = z.object({
	id: z.string(),
	ativo: z.boolean(),
})

/**
 * Recusa deixar a equipe sem quem a administre.
 *
 * A contagem trava as linhas antes de contar. Sem o lock, dois Donos saindo ao
 * mesmo tempo leem "somos dois", os dois passam, e o sistema fica sem nenhum — ninguém para
 * convidar, trocar papel ou redistribuir, e sem caminho de volta pela própria API.
 *
 * Mora aqui, e é chamada também por `EditarPermissoes`, porque rebaixar o último
 * Dono produz exatamente o mesmo estado que desativá-lo. Duas cópias desta regra é
 * como uma delas acaba mais permissiva que a outra.
 */
export async function garantirQueNaoEOUltimoDono(
	usuarios: UsuarioRepository,
	alvo: Usuario,
	transaction: Transaction,
): Promise<void> {
	if (alvo.papel !== Papel.DONO || !alvo.ativo) return

	const ativos = await usuarios.travarDonosAtivos(transaction)
	if (ativos.length <= 1) {
		throw new BaseError<ApplicationErrors>('ULTIMO_DONO')
	}
}

@injectable()
export class DesativarUsuario extends Handler<
	typeof DesativarUsuarioInputSchema,
	typeof DesativarUsuarioOutputSchema
> {
	readonly name = 'desativar_usuario'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.DONO] as const
	readonly inputSchema = DesativarUsuarioInputSchema
	readonly outputSchema = DesativarUsuarioOutputSchema

	constructor(
		private readonly usuarioRepository: UsuarioRepository,
		private readonly carteira: CarteiraDoCorretor,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			/**
			 * A si mesmo é verificado antes de tudo, e independe de ser o último: um
			 * administrador que se desativa fica trancado do lado de fora e precisa de outra
			 * pessoa para voltar. Desativar é sobre outra pessoa — sair é assunto de quem fica.
			 */
			if (!input.ativo && input.id === ctx.usuario!.id) {
				throw new BaseError<ApplicationErrors>('NAO_PODE_DESATIVAR_A_SI_MESMO')
			}

			/**
			 * Travado: a saída ou a troca de papel espera uma transferência em andamento, e vê a carteira.
			 * Com destino, as duas linhas na ordem do id, a mesma de `transferirCarteira` (review da #83):
			 * travar quem sai antes, e o destino só dentro da transferência, deixaria esta saída e uma
			 * transferência do destino para quem sai se esperando em círculo.
			 */
			const ordem =
				!input.ativo && input.destinoId ? [...new Set([input.id, input.destinoId])].sort() : [input.id]
			let alvo: Usuario | null = null
			for (const id of ordem) {
				const travado = await this.usuarioRepository.findByIdTravado(id, transaction)
				if (id === input.id) alvo = travado
			}
			if (!alvo) {
				throw new BaseError<ApplicationErrors>('USUARIO_NAO_ENCONTRADO')
			}

			let levouACarteiraPara: { destinoId: string; destinoNome: string } | null = null
			if (input.ativo) {
				alvo.reativar()
			} else {
				await garantirQueNaoEOUltimoDono(this.usuarioRepository, alvo, transaction)
				levouACarteiraPara = await this.levarACarteira(alvo, input.destinoId, transaction)
				alvo.desativar()
			}

			await this.usuarioRepository.save(alvo, transaction)

			await this.auditar(transaction, ctx, {
				entidade: 'usuario',
				entidadeId: alvo.id.value,
				clienteId: null,
				dados: { ativo: alvo.ativo, ...levouACarteiraPara },
			})

			return { id: alvo.id.value, ativo: alvo.ativo }
		})
	}

	/**
	 * O corretor que ainda atende alguém só sai passando a carteira, na mesma transação. Devolve o
	 * destino quando houve transferência — é o que a auditoria da desativação registra.
	 */
	private async levarACarteira(
		alvo: Usuario,
		destinoId: string | undefined,
		transaction: Transaction,
	): Promise<{ destinoId: string; destinoNome: string } | null> {
		if (alvo.papel !== Papel.CORRETOR) return null
		if ((await this.carteira.tamanho(alvo.id.value, transaction)) === 0) return null
		if (!destinoId) throw new BaseError<ApplicationErrors>('CARTEIRA_SEM_DESTINO')
		const { destinoNome } = await transferirCarteira(
			this.usuarioRepository,
			this.carteira,
			alvo.id.value,
			destinoId,
			transaction,
		)
		return { destinoId, destinoNome }
	}
}
