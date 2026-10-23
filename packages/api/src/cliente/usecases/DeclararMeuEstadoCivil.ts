import { EstadoCivil } from '@cliente/enums'
import type { ApplicationErrors } from '@cliente/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { ACEITAM_RENDA } from '@jornada/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthErrors } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { GravarEstadoCivilDoCliente } from './GravarEstadoCivilDoCliente'

export const DeclararMeuEstadoCivilInputSchema = z.object({ estadoCivil: z.enum(EstadoCivil) })
export const DeclararMeuEstadoCivilOutputSchema = z.object({ estadoCivil: z.enum(EstadoCivil) })

/**
 * O cliente declara o próprio estado civil pelo app (task 106, frente D): a 05B pergunta antes da renda e a 20.1
 * pede a quem ainda não o tem. É o que decide a certidão da segunda leva.
 *
 * Travas na ordem do `InformarRenda`: o cliente e depois a jornada. A D-10 é conferida **depois** da trava: aceita
 * com o estado civil ainda nulo, ou com a jornada nos estados que ainda aceitam a renda **e sem negociação viva do
 * cliente** (emenda da revisão de 21/10: a negociação do cliente de origem Hub corre junto com a jornada do app em
 * qualquer etapa); fora disso, com um valor já declarado e diferente, 409 `ESTADO_CIVIL_JA_DECLARADO` (com o
 * processo andando, quem troca é o corretor, pela B09). A negociação viva é a `findAtivaDoCliente`, lida sem trava
 * própria depois da trava do cliente: quem abre negociação trava o cliente antes (`exigirCreditoLiberado`), então
 * esta leitura vê o que o outro gravou ou o segura até o commit. O mesmo valor de agora responde igual sem gravar nem auditar: a 05B manda o PUT a cada toque na renda.
 * A gravação e o evento são do `GravarEstadoCivilDoCliente`, na mesma transação.
 */
@injectable()
export class DeclararMeuEstadoCivil extends Handler<
	typeof DeclararMeuEstadoCivilInputSchema,
	typeof DeclararMeuEstadoCivilOutputSchema
> {
	readonly name = 'declarar_meu_estado_civil'
	/** Quem grava o evento é o `GravarEstadoCivilDoCliente`: o caminho do PUT igual sai sem evento, de propósito. */
	readonly auditoria = 'somente-leitura'
	override readonly publico = true
	readonly inputSchema = DeclararMeuEstadoCivilInputSchema
	readonly outputSchema = DeclararMeuEstadoCivilOutputSchema

	constructor(
		private readonly clientes: ClienteRepository,
		private readonly jornadas: JornadaRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly gravar: GravarEstadoCivilDoCliente,
	) {
		super()
	}

	protected handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const clienteId = ctx.clienteId
		if (!clienteId) throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		return this.withTransaction(ctx, async tx => {
			const cliente = await this.clientes.findByIdForUpdate(clienteId, tx)
			if (!cliente) throw new BaseError<ApplicationErrors>('CLIENTE_NAO_ENCONTRADO')

			const atual = cliente.estadoCivil
			if (atual === input.estadoCivil) return { estadoCivil: atual }
			if (atual !== null) {
				const jornada = await this.jornadas.findByClienteIdForUpdate(clienteId, tx)
				if (!jornada || !ACEITAM_RENDA.has(jornada.estado))
					throw new BaseError<ApplicationErrors>('ESTADO_CIVIL_JA_DECLARADO')
				// leitura simples depois da trava do cliente: quem abre negociação trava o cliente antes
				if (await this.negociacoes.findAtivaDoCliente(clienteId, tx))
					throw new BaseError<ApplicationErrors>('ESTADO_CIVIL_JA_DECLARADO')
			}
			return this.gravar.execute(input, { ...ctx, tx })
		})
	}
}
