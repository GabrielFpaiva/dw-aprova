import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import { ConsultaCreditoProvider, type VeredictoDoBureau } from './ConsultaCreditoProvider'
import type { CreditoErrors } from './CreditoErrors'

/**
 * O que produção recebe enquanto o contrato do Serasa não existe. Mesmo raciocínio do
 * `PushNaoConfigurado`: o mock aqui liberaria todo mundo sem consultar ninguém, e a triagem
 * inteira viraria teatro. Falhar deixa a consulta `FALHOU`, retentável quando a credencial chegar.
 */
@injectable()
export class ConsultaCreditoNaoConfigurada extends ConsultaCreditoProvider {
	async consultar(_cpf: string): Promise<VeredictoDoBureau> {
		throw new BaseError<CreditoErrors>('BUREAU_NAO_CONFIGURADO')
	}
}
