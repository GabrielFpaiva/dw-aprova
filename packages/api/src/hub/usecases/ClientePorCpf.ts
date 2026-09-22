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
 * A14.1 · CPF já cadastrado: o cadastro manual recebeu `CLIENTE_JA_CADASTRADO` e a tela mostra o
 * cliente que existe, com "Abrir cliente". Devolve só o id — o cartão sai da A04
 * (`GET /hub/admin/clientes/:id`), que já tem nome, carteira, etapa e interesses.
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
