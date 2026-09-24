import { randomInt } from 'node:crypto'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { CarteiraDoCorretor, UsuarioRepository } from '@equipe/repositories'
import { Papel } from '@shared/auth'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const EscolherCorretorInputSchema = z.object({
	/** O código do link por onde o cliente chegou, quando chegou por um. */
	codigoCorretor: z.string().min(1).max(16).optional(),
})

export const EscolherCorretorOutputSchema = z.object({
	/** Nulo só quando não há nenhum corretor ativo (plano da fase 2C, decisão 5). */
	corretorId: z.string().nullable(),
})

/**
 * Quem atende o cliente que chega pelo app (spec do Hub sem admin, decisão 5: todo cliente tem
 * corretor). O do link, se o código é de um corretor ativo; senão, o de menos clientes em
 * atendimento, com empate sorteado — o molde do `EscolherCorrespondente`.
 *
 * **Não tem rota, e por isso pode ser público.** Quem chama é o `IdentificarCliente`, a porta do
 * app, que roda antes de existir conta e passa o próprio `ctx`, sem usuário. Não há como chegar
 * aqui de fora.
 */
@injectable()
export class EscolherCorretor extends Handler<
	typeof EscolherCorretorInputSchema,
	typeof EscolherCorretorOutputSchema
> {
	readonly name = 'escolher_corretor'
	/** Só lê e sorteia; quem grava o corretor no cliente — e o evento — é o `identificar_cliente`. */
	readonly auditoria = 'somente-leitura'
	override readonly publico = true
	readonly inputSchema = EscolherCorretorInputSchema
	readonly outputSchema = EscolherCorretorOutputSchema

	constructor(
		private readonly usuarioRepository: UsuarioRepository,
		private readonly carteira: CarteiraDoCorretor,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		/** Link velho de quem saiu não deixa o cliente sem corretor: cai na distribuição. */
		if (input.codigoCorretor) {
			const doLink = await this.usuarioRepository.findByCodigoCorretor(input.codigoCorretor, ctx.tx)
			if (doLink?.ativo && doLink.papel === Papel.CORRETOR) return { corretorId: doLink.id.value }
		}

		const ids = (await this.usuarioRepository.findCorretoresAtivos(ctx.tx)).map(pessoa => pessoa.id.value)
		if (ids.length === 0) return { corretorId: null }

		const carga = await this.carteira.emAtendimento(ids, ctx.tx)
		const menor = Math.min(...ids.map(id => carga.get(id) ?? 0))
		const empatados = ids.filter(id => (carga.get(id) ?? 0) === menor)

		/** Sorteio pelo mesmo motivo do `EscolherCorrespondente`: com todos em zero, o primeiro levaria tudo. */
		return { corretorId: empatados[randomInt(empatados.length)] as string }
	}
}
