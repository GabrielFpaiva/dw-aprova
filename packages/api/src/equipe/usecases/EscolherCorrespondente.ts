import { randomInt } from 'node:crypto'
import type { ApplicationErrors } from '@equipe/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProcessosDoCorrespondente, UsuarioRepository } from '@equipe/repositories'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const EscolherCorrespondenteInputSchema = z.object({})

export const EscolherCorrespondenteOutputSchema = z.object({
	correspondenteId: z.string(),
})

/**
 * Quem recebe o próximo processo de financiamento.
 *
 * **Não tem rota, e nem por isso é público.** Quem chama é a sinalização "documentação
 * anexada" (`conducao/usecases/SinalizarDocumentacaoAnexada`, fase 1D), passando o `ctx` que
 * recebeu — a atribuição é disparada pela sinalização, não por uma tela de equipe. `papeis` fica
 * indefinido, o que no `Handler` significa "basta estar autenticado": quem sinaliza é o
 * corretor, e é a sinalização que decide se ele podia.
 *
 * É por isto que a permissão vive no `Handler` e não na rota. Não há rota onde colocá-la.
 */
@injectable()
export class EscolherCorrespondente extends Handler<
	typeof EscolherCorrespondenteInputSchema,
	typeof EscolherCorrespondenteOutputSchema
> {
	readonly name = 'escolher_correspondente'
	/** Só lê e sorteia; quem grava a atribuição — e o evento — é `sinalizar_documentacao_anexada`. */
	readonly auditoria = 'somente-leitura'
	readonly inputSchema = EscolherCorrespondenteInputSchema
	readonly outputSchema = EscolherCorrespondenteOutputSchema

	constructor(
		private readonly usuarioRepository: UsuarioRepository,
		private readonly processos: ProcessosDoCorrespondente,
	) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		/** O filtro é do repositório: ativo, disponível e correspondente. Ninguém mais entra. */
		const candidatos = await this.usuarioRepository.findCorrespondentesDisponiveis(ctx.tx)

		/**
		 * Estado real, não exceção esquecida. A sinalização recusa e nada muda, e ninguém é
		 * avisado: o corretor tenta de novo quando houver alguém disponível — atribuir a alguém
		 * inativo para "não travar" mandaria o processo para quem não vai olhar para ele.
		 */
		if (candidatos.length === 0) {
			throw new BaseError<ApplicationErrors>('SEM_CORRESPONDENTE_DISPONIVEL')
		}

		let ids = candidatos.map(pessoa => pessoa.id.value)
		const carga = await this.processos.contarAbertosPorCorrespondente(ids, ctx.tx)

		while (ids.length > 0) {
			const menor = Math.min(...ids.map(id => carga.get(id) ?? 0))
			const empatados = ids.filter(id => (carga.get(id) ?? 0) === menor)

			/**
			 * Sorteio, e não o primeiro da lista: com a fila vazia todo mundo empata em zero, e
			 * "o primeiro" seria sempre a mesma pessoa — quem tem o menor id receberia todo
			 * processo novo até acumular um a mais que os outros.
			 *
			 * `randomInt` do `node:crypto` pelo mesmo motivo do código do corretor: distribuição
			 * uniforme de verdade, sem o viés de módulo que `Math.random()` mal usado produz.
			 */
			const escolhido = empatados[randomInt(empatados.length)] as string
			if (await this.segueNaFila(escolhido, ctx)) return { correspondenteId: escolhido }
			ids = ids.filter(id => id !== escolhido)
		}
		throw new BaseError<ApplicationErrors>('SEM_CORRESPONDENTE_DISPONIVEL')
	}

	/**
	 * Trava o escolhido para leitura (`for share`) até o fim da transação de quem chamou e reconfere,
	 * como a `EscolherCorretor`. A saída do correspondente (`DesativarUsuario`) trava a linha dele e
	 * passa adiante os processos que já estão gravados: sem esta trava, uma saída que terminasse entre
	 * a escolha e a gravação deixava o processo novo com uma conta inativa, fora de toda fila (review
	 * das telas do Gerente, item 43). Com ela, a saída espera e leva o processo junto; se a saída chegou
	 * antes, o próximo da fila atende.
	 */
	private async segueNaFila(id: string, ctx: ExecutionContext): Promise<boolean> {
		const pessoa = ctx.tx
			? await this.usuarioRepository.findByIdCompartilhado(id, ctx.tx)
			: await this.usuarioRepository.findById(id)
		return pessoa?.ativo === true && pessoa.disponivel && pessoa.papel === Papel.CORRESPONDENTE
	}
}
