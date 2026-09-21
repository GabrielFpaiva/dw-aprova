import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { TipoSolicitacao } from '@solicitacao/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AbrirSolicitacao } from '@solicitacao/usecases'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const PedirLiberacaoDeAcessoInputSchema = z.object({
	negociacaoId: z.uuid(),
	motivo: z.string().trim().min(1).max(500),
})

export const PedirLiberacaoDeAcessoOutputSchema = z.object({ solicitacaoId: z.string() })

/**
 * O "Pedir ao admin" da B09 — `POST /negociacoes/:negociacaoId/liberacao-de-acesso`.
 *
 * É `AbrirSolicitacao` com o tipo fixo em `LIBERACAO_DE_ACESSO`, e não uma fila nova: delega
 * a regra inteira (negociação encerrada, prazo já vencido, uma pendente por vez naquela
 * negociação) para `AbrirSolicitacao`, em vez de duplicá-la aqui — a mesma razão pela qual
 * este pedido reusa `Solicitacao` em primeiro lugar. `unidadeNovaId` não entra na entrada:
 * esta tela não troca unidade, e expor o campo confundiria o corretor sobre o que está
 * pedindo.
 *
 * Um usecase chamando outro é o caminho descrito no próprio `Handler` — é assim que
 * `papeis` continua valendo mesmo sem requisição HTTP no meio.
 */
@injectable()
export class PedirLiberacaoDeAcesso extends Handler<
	typeof PedirLiberacaoDeAcessoInputSchema,
	typeof PedirLiberacaoDeAcessoOutputSchema
> {
	readonly name = 'pedir_liberacao_de_acesso'
	/**
	 * Não escreve nada ele mesmo: quem abre a solicitação — e grava o evento — é o
	 * `AbrirSolicitacao`. Auditar aqui também poria dois eventos da mesma ação na A12.
	 */
	readonly auditoria = 'somente-leitura'
	/** Quem perdeu o acesso é quem pede de volta. O administrador decide, em `AprovarSolicitacao`. */
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = PedirLiberacaoDeAcessoInputSchema
	readonly outputSchema = PedirLiberacaoDeAcessoOutputSchema

	constructor(private readonly abrirSolicitacao: AbrirSolicitacao) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const { id } = await this.abrirSolicitacao.execute(
			{
				negociacaoId: input.negociacaoId,
				tipo: TipoSolicitacao.LIBERACAO_DE_ACESSO,
				motivo: input.motivo,
				unidadeNovaId: null,
			},
			ctx,
		)

		return { solicitacaoId: id }
	}
}
