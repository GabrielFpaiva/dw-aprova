// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { LeiturasDoHub } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import { CPFSchema } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ClientePorCpfInputSchema = z.object({ cpf: CPFSchema })
export const ClientePorCpfOutputSchema = z.object({ id: z.string() })

/**
 * Cliente pelo CPF, para o administrador geral. Devolve só o id.
 *
 * Nasceu para a A14.1: o cadastro manual recebia `CLIENTE_JA_CADASTRADO` e a tela procurava o
 * cliente por aqui. Desde a fase 1C da spec `2026-09-23-hub-sem-admin-design.md`, o próprio 409
 * leva o `clienteId` quando o CPF está no alcance de quem cadastra, e a A14 não chama mais esta
 * leitura. Ela fica porque a spec a lista entre as que passam ao Dono na fase 2; se seguir sem
 * chamador, sai com as leituras órfãs dessa fase.
 *
 * Só o administrador geral, como a A04: dizer se um CPF é cliente é informação sobre a pessoa, e o
 * corretor só enxerga a própria carteira.
 */
@injectable()
export class ClientePorCpf extends Handler<
	typeof ClientePorCpfInputSchema,
	typeof ClientePorCpfOutputSchema
> {
	readonly name = 'hub_cliente_por_cpf'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.ADMIN_GERAL] as const
	readonly inputSchema = ClientePorCpfInputSchema
	readonly outputSchema = ClientePorCpfOutputSchema

	constructor(private readonly leituras: LeiturasDoHub) {
		super()
	}

	protected async handle(input: this['input']): Promise<this['output']> {
		const id = await this.leituras.clienteIdPorCpf(input.cpf)
		if (!id) throw new BaseError('CLIENTE_NAO_ENCONTRADO')
		return { id }
	}
}
