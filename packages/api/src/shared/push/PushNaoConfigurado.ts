import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import type { PushErrors } from './PushErrors'
import { type EnvioDePush, PushProvider, type ResultadoDoPush } from './PushProvider'

/**
 * O que produção usa enquanto `FCM_SERVICE_ACCOUNT` não existir: **falha todo envio**.
 *
 * Por que não o `MockPushProvider`. Ele devolve `ENTREGUE` sem entregar nada, que é o certo
 * em teste e desastroso em produção: o consumidor marcaria `ENVIADO`, auditaria entrega
 * positiva e a mensagem sumiria em silêncio, sem ficar retentável quando a credencial
 * chegasse. Falhar deixa o aviso na fila e o erro no log — barulhento, e recuperável.
 *
 * Isto não derruba a rotina: o consumidor devolve o aviso à fila e a execução conta a falha,
 * do mesmo jeito que faria com o FCM fora do ar. As outras varreduras seguem.
 */
@injectable()
export class PushNaoConfigurado extends PushProvider {
	async enviar(_envio: EnvioDePush): Promise<ResultadoDoPush> {
		throw new BaseError<PushErrors>('PUSH_NAO_CONFIGURADO', {
			dica: 'Defina FCM_SERVICE_ACCOUNT para entregar push (ver task Infra · Provisionar o Firebase)',
		})
	}
}
