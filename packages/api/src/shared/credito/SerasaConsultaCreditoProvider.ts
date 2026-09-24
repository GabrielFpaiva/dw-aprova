import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import { ConsultaCreditoProvider, type VeredictoDoBureau } from './ConsultaCreditoProvider'
import type { CreditoErrors } from './CreditoErrors'

/**
 * O lugar do contrato do Serasa — que ainda não existe.
 *
 * A spec de 02/09 marca o fornecedor como "contratado", e em 23/09 nenhuma fonte confirmou produto,
 * endpoint, credencial ou o que conta como bloqueio. Escrever a chamada HTTP agora seria inventar
 * um contrato. Esta classe fixa o que já é certo — a credencial vem do ambiente e falta dela quebra
 * na construção, como no `ResendEmailProvider` — e recusa consultar até o contrato chegar.
 *
 * Quando chegar: `consultar` faz a chamada com `fetch`, traduz a resposta para `VeredictoDoBureau`,
 * e todo erro de rede ou HTTP vira `BUREAU_INDISPONIVEL` (o `ConsultarCredito` já põe o teto de
 * tempo), e `configurado` passa a `true`. O `SHARED_REGISTRY.real` já troca
 * `ConsultaCreditoNaoConfigurada` por esta classe quando `SERASA_CLIENT_ID` existe, como o push
 * faz com `FCM_SERVICE_ACCOUNT`.
 */
@injectable()
export class SerasaConsultaCreditoProvider extends ConsultaCreditoProvider {
	/**
	 * `false` até o `consultar` existir de verdade. A credencial sozinha não liga a consulta: falta o
	 * contrato, a chamada com `fetch`. Com `true` e este `consultar` que só lança, todo cadastro do
	 * Hub viraria `FALHOU` pendente e toda jornada do app pararia esperando uma reconsulta que nunca
	 * responde — o contrário da decisão A (24/09), que manda seguir como antes enquanto não há bureau.
	 */
	readonly configurado = false

	constructor() {
		super()
		// Só a presença é conferida agora. Nada é guardado: sem uso, um campo seria erro do
		// `noUnusedLocals`, e a URL não vai para os detalhes do erro, que acabam em log.
		if (!process.env.SERASA_API_URL || !process.env.SERASA_CLIENT_ID || !process.env.SERASA_CLIENT_SECRET) {
			throw new Error(
				'Defina SERASA_API_URL, SERASA_CLIENT_ID e SERASA_CLIENT_SECRET para consultar o Serasa',
			)
		}
	}

	async consultar(_cpf: string): Promise<VeredictoDoBureau> {
		throw new BaseError<CreditoErrors>('CONTRATO_DO_SERASA_PENDENTE')
	}
}
