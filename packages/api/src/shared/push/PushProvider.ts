import { BaseError } from '@shared/types/BaseError'
import type { PushErrors } from './PushErrors'

export interface EnvioDePush {
	readonly token: string
	readonly titulo: string
	readonly corpo: string
	/** Para o app saber onde abrir. Só string: o FCM recusa valor que não seja. */
	readonly dados?: Readonly<Record<string, string>>
	/**
	 * Até quando a mensagem vale. O FCM guarda o push de aparelho desligado por até 4 semanas, e
	 * "sua visita é daqui a pouco" entregue depois da visita informa errado. Passado o prazo, o FCM
	 * descarta.
	 */
	readonly validoAte?: Date
	/** Para onde o toque leva no navegador (push web). URL absoluta: o FCM exige HTTPS. */
	readonly link?: string
}

/**
 * O que o transporte respondeu. **Não é sucesso contra falha** — é uma distinção que muda o
 * que o chamador faz em seguida:
 *
 * - `ENTREGUE`: o serviço aceitou a mensagem. Não quer dizer que a pessoa viu.
 * - `TOKEN_MORTO`: aquele aparelho não existe mais (app desinstalado, token rotacionado). O
 *   chamador apaga o dispositivo. Tentar de novo nunca vai funcionar.
 *
 * Falha temporária — rede, serviço fora, credencial errada — é exceção, não valor de
 * retorno, porque ela pede nova tentativa e as duas acima não.
 */
export type ResultadoDoPush = 'ENTREGUE' | 'TOKEN_MORTO'

export function validarToken(token: string): void {
	if (!token.trim()) {
		throw new BaseError<PushErrors>('TOKEN_VAZIO')
	}
}

/**
 * A porta por onde sai todo push para o app do cliente: confirmação de visita, lembrete de
 * 24 h e de 2 h, aviso de alteração e de cancelamento, e adiante as decisões administrativas.
 *
 * Quem decide se e quando um push sai é o usecase — esta porta só entrega, e só sabe de um
 * aparelho por vez. Quem tem três aparelhos recebe três chamadas.
 *
 * **Por que existe antes de haver app.** O `packages/app` ainda não foi construído e a
 * credencial do FCM não foi provisionada. A porta permite o consumidor da fila nascer,
 * rodar e ser testado contra o Postgres hoje, com o `MockPushProvider`, e trocar de
 * adaptador num arquivo quando o app existir — o mesmo caminho que `EmailProvider` já
 * percorreu e que a spec de arquitetura de 02/09 prevê para fornecedor indefinido.
 */
export abstract class PushProvider {
	abstract enviar(envio: EnvioDePush): Promise<ResultadoDoPush>
}
