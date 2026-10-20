import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import type { ProvaDeVidaErrors } from './ProvaDeVidaErrors'
import {
	type AvisoConferido,
	type DecisaoDaIdentidade,
	type ImagensDoDocumento,
	ProvaDeVidaProvider,
	type SessaoAberta,
} from './ProvaDeVidaProvider'

const recusar = (): never => {
	throw new BaseError<ProvaDeVidaErrors>('PROVA_DE_VIDA_NAO_CONFIGURADA', {
		dica: 'Defina DIDIT_API_KEY, DIDIT_WORKFLOW_ID e DIDIT_WEBHOOK_SECRET (task 29, frente 4)',
	})
}

/**
 * O que produção recebe sem as credenciais da Didit. Como a `ConsultaCreditoNaoConfigurada`: o Mock aqui aprovaria
 * todo mundo. Com `configurado = false`, o `GET /jornada` manda ao explorar com a faixa e a rota da sessão dá 404;
 * as chamadas que lançam são a rede de quem esquecer de olhar a flag.
 */
@injectable()
export class ProvaDeVidaNaoConfigurada extends ProvaDeVidaProvider {
	readonly configurado = false
	readonly nome = 'DIDIT' as const

	async abrirSessao(): Promise<SessaoAberta> {
		return recusar()
	}

	async decisao(): Promise<DecisaoDaIdentidade> {
		return recusar()
	}

	async baixarDocumento(): Promise<ImagensDoDocumento> {
		return recusar()
	}

	async apagarSessao(): Promise<void> {
		recusar()
	}

	async apagarUsuario(): Promise<void> {
		recusar()
	}

	conferirAviso(): AvisoConferido | null {
		return null
	}
}
