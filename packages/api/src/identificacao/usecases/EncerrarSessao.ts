import type { ApplicationErrors } from '@identificacao/errors'
import { hashDe } from '@identificacao/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SessaoRepository } from '@identificacao/repositories'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const EncerrarSessaoInputSchema = z.object({ refreshToken: z.string().min(20).max(200) })
export const EncerrarSessaoOutputSchema = z.object({ encerrada: z.literal(true) })

/**
 * O "Sair" do Perfil (task 31, decisão 6): revoga **só** a sessão daquele refresh. A do outro aparelho segue. O token
 * curto que saiu dela cai junto, porque o middleware confere a sessão a cada requisição (`verificarClienteDaSessao`).
 *
 * Refresh desconhecido, revogado ou já substituído é `SESSAO_INVALIDA` (plano R1), a mesma resposta do
 * `RenovarSessao` ao mesmo token, e sem o alarme do reuso: quem sai não está roubando nada. A spec pedia 204 nesses
 * casos; o `Handler` que registra exige um evento por execução, e sem sessão não há cliente para auditar.
 */
@injectable()
export class EncerrarSessao extends Handler<
	typeof EncerrarSessaoInputSchema,
	typeof EncerrarSessaoOutputSchema
> {
	readonly name = 'encerrar_sessao'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = EncerrarSessaoInputSchema
	readonly outputSchema = EncerrarSessaoOutputSchema

	constructor(private readonly sessoes: SessaoRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const agora = new Date()
		const encerrou = await this.withTransaction(ctx, async tx => {
			const sessao = await this.sessoes.findByRefreshHashForUpdate(hashDe(input.refreshToken), tx)
			if (!sessao || sessao.foiSubstituida || !sessao.vigente(agora)) return false
			sessao.revogar(agora)
			await this.sessoes.save(sessao, tx)
			/**
			 * O autor é o dono do refresh, e não a identidade do cabeçalho (review da #289): a rota é pública, e o
			 * `autorDe` põe `ctx.usuario` ou `ctx.clienteId` na frente. Com o Bearer de outro cliente, ou com a sessão do
			 * Hub, o evento da saída deste cliente sairia com outro autor.
			 */
			const { usuario: _usuario, ...semUsuario } = ctx
			await this.auditar(
				tx,
				{ ...semUsuario, clienteId: sessao.clienteId },
				{
					entidade: 'cliente',
					entidadeId: sessao.clienteId,
					clienteId: sessao.clienteId,
					dados: { sessaoId: sessao.id.value },
				},
			)
			return true
		})
		if (!encerrou) throw new BaseError<ApplicationErrors>('SESSAO_INVALIDA')
		return { encerrada: true }
	}
}
