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
 * tempo). Depois o `SHARED_REGISTRY.real` troca `ConsultaCreditoNaoConfigurada` por esta classe
 * quando `SERASA_CLIENT_ID` existir, como o push faz com `FCM_SERVICE_ACCOUNT`.
 */
@injectable()
export class SerasaConsultaCreditoProvider extends ConsultaCreditoProvider {
	/** Só a presença do segredo é conferida agora; guardá-lo sem uso seria erro do `noUnusedLocals`. */
	private readonly url: string

	constructor() {
		super()
		const url = process.env.SERASA_API_URL
		if (!url || !process.env.SERASA_CLIENT_ID || !process.env.SERASA_CLIENT_SECRET) {
			throw new Error(
				'Defina SERASA_API_URL, SERASA_CLIENT_ID e SERASA_CLIENT_SECRET para consultar o Serasa',
			)
		}
		this.url = url
	}

	async consultar(_cpf: string): Promise<VeredictoDoBureau> {
		throw new BaseError<CreditoErrors>('CONTRATO_DO_SERASA_PENDENTE', { url: this.url })
	}
}
