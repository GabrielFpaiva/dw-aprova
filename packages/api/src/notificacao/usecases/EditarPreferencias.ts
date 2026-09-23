// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PreferenciaRepository } from '@notificacao/repositories'
import { PAPEIS_INTERNOS } from '@shared/auth'
import { TIPOS_COM_PREFERENCIA } from '@shared/notificacao'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { PreferenciasSchema } from './VerPreferencias'

/**
 * O "Salvar" da `G04`. Vale só para quem salva — o `usuario_id` sai da sessão. Muda o e-mail das
 * notificações que nascerem daqui em diante; as que já existem mantêm o que foi decidido.
 */
@injectable()
export class EditarPreferencias extends Handler<typeof PreferenciasSchema, typeof PreferenciasSchema> {
	readonly name = 'editar_preferencias_de_notificacao'
	readonly auditoria = 'registra'
	override readonly papeis = PAPEIS_INTERNOS
	readonly inputSchema = PreferenciasSchema
	readonly outputSchema = PreferenciasSchema

	constructor(private readonly preferencias: PreferenciaRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuarioId = ctx.usuario!.id
		const tiposSemEmail = TIPOS_COM_PREFERENCIA.filter(tipo => !input.emailPorTipo[tipo])

		return this.withTransaction(ctx, async tx => {
			await this.preferencias.salvar(usuarioId, { tiposSemEmail, frequencia: input.frequencia }, tx)
			await this.auditar(tx, ctx, {
				entidade: 'usuario',
				entidadeId: usuarioId,
				clienteId: null,
				dados: { tiposSemEmail, frequencia: input.frequencia },
			})
			return input
		})
	}
}
