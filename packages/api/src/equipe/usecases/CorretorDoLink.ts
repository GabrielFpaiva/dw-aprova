// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UsuarioRepository } from '@equipe/repositories'
import { Papel } from '@shared/auth'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const CorretorDoLinkInputSchema = z.object({
	/** O código do link por onde a pessoa chegou, quando chegou por um. */
	/** O código só tem maiúsculas; o link digitado ou colado pode chegar em minúsculas ou com espaço. */
	codigoCorretor: z.string().trim().toUpperCase().pipe(z.string().min(1).max(16)).optional(),
})

export const CorretorDoLinkOutputSchema = z.object({
	/** Nulo sem código, com código que não existe ou de quem não está mais ativo. */
	corretorId: z.string().nullable(),
})

/**
 * O corretor do link por onde a pessoa chegou: o app (`IdentificarCliente`) e a página de captura
 * (`CapturarLead`, `corretor=` na URL).
 *
 * **Até a task 60 era o `EscolherCorretor`**, que sem código sorteava o corretor de menos clientes em
 * atendimento. A distribuição automática acabou (decisão da supertask de 29/09): todo lead cai na fila do
 * Gerente, que tria e atribui (task 63). Sem código válido, não há corretor. A carga
 * (`CarteiraDoCorretor.emAtendimento`) fica no repositório, sem chamador.
 *
 * **Não tem rota, e por isso pode ser público.** Quem chama são as duas portas sem sessão, que passam o
 * próprio `ctx`, sem usuário. Não há como chegar aqui de fora.
 */
@injectable()
export class CorretorDoLink extends Handler<
	typeof CorretorDoLinkInputSchema,
	typeof CorretorDoLinkOutputSchema
> {
	readonly name = 'corretor_do_link'
	/** Só lê; quem grava o corretor (no cliente ou no lead) — e o evento — é quem chamou. */
	readonly auditoria = 'somente-leitura'
	override readonly publico = true
	readonly inputSchema = CorretorDoLinkInputSchema
	readonly outputSchema = CorretorDoLinkOutputSchema

	constructor(private readonly usuarioRepository: UsuarioRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		if (!input.codigoCorretor) return { corretorId: null }
		const doLink = await this.usuarioRepository.findByCodigoCorretor(input.codigoCorretor, ctx.tx)
		if (doLink && (await this.segueAtivo(doLink.id.value, ctx))) return { corretorId: doLink.id.value }
		return { corretorId: null }
	}

	/**
	 * Trava o do link para leitura (`for share`) até o fim da transação de quem chamou e reconfere
	 * (review da #80). Uma saída em andamento termina antes; se ela o desativou, o link não dá corretor —
	 * em vez de o trigger da 0038 recusar a gravação e a primeira tela do app dar 500.
	 */
	private async segueAtivo(id: string, ctx: ExecutionContext): Promise<boolean> {
		const pessoa = ctx.tx
			? await this.usuarioRepository.findByIdCompartilhado(id, ctx.tx)
			: await this.usuarioRepository.findById(id)
		return pessoa?.ativo === true && pessoa.papel === Papel.CORRETOR
	}
}
