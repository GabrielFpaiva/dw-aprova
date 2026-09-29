import type { ApplicationErrors } from '@cliente/errors'
import type { AuthenticatedUser } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import { alcanca, escopoDe } from './EscopoDeClientes'

/**
 * O CPF repetido num cadastro do Hub, com o alcance de quem cadastra (fase 1C da spec
 * `2026-09-23-hub-sem-admin-design.md`, estado A14.1). Serve ao `CadastrarCliente` (B14) e ao
 * `CadastrarLeadPeloHub` (B01): as duas portas de entrada respondem o mesmo, e a regra mora aqui para
 * uma delas não acabar dizendo mais que a outra.
 *
 * No alcance, o 409 leva o id em `publicDetails` e a tela abre o cliente. Fora dele (cliente de
 * outro corretor, ou ainda sem corretor), o 409 diz só que o CPF já é cliente. Isso quem cadastra
 * já sabia antes desta fase; o que não sai é id, nome, corretor ou etapa.
 *
 * A pergunta é de carteira, e `alcanca` responde exatamente isso, com o cliente já na mão. O
 * `findNoEscopo` do repositório existe para o correspondente, que alcança pela negociação e não
 * cadastra.
 */
export function erroDoCpfRepetido(
	existente: { id: { value: string }; corretorId: { value: string } | null },
	usuario: AuthenticatedUser,
): BaseError<ApplicationErrors> {
	if (alcanca(escopoDe(usuario), existente.corretorId?.value ?? null)) {
		return new BaseError<ApplicationErrors>('CLIENTE_JA_CADASTRADO', undefined, {
			clienteId: existente.id.value,
		})
	}
	return new BaseError<ApplicationErrors>('CLIENTE_FORA_DA_CARTEIRA')
}
