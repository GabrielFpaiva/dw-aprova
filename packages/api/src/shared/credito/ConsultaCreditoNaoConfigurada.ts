import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import { ConsultaCreditoProvider, type VeredictoDoBureau } from './ConsultaCreditoProvider'
import type { CreditoErrors } from './CreditoErrors'

/**
 * O que produção recebe enquanto a credencial do Serasa não existe. Mesmo raciocínio do
 * `PushNaoConfigurado`: o mock aqui liberaria todo mundo sem consultar ninguém, e a triagem
 * inteira viraria teatro.
 *
 * `configurado = false` faz os usecases nem chamarem `consultar`: o Hub cadastra sem jornada e o
 * app fica em `CPF_INFORMADO`, como antes da consulta existir. O `consultar` que lança é a rede de
 * segurança de quem esquecer de olhar a flag: vira `FALHOU`, e nunca libera ninguém.
 */
@injectable()
export class ConsultaCreditoNaoConfigurada extends ConsultaCreditoProvider {
	readonly configurado = false

	async consultar(_cpf: string): Promise<VeredictoDoBureau> {
		throw new BaseError<CreditoErrors>('BUREAU_NAO_CONFIGURADO')
	}
}
