import { diaMes, hora } from './formatar'

/**
 * O último aviso de desistência da negociação (`desistenciaAvisada` da B08, task 44). Vem da trilha:
 * a decisão 7a segue valendo, aviso não é estado, e avisar de novo é legítimo.
 */
export interface DesistenciaAvisada {
	/** Texto ISO no JSON da leitura. */
	em: Date | string
	por: string
	peloLeitor: boolean
}

type Aviso = DesistenciaAvisada | null | undefined

/** "Você avisou o Gerente em 29/09 às 10:05.", ou o nome de quem avisou antes de uma troca de carteira. */
export function notaDaDesistencia(aviso: Aviso): string | null {
	if (!aviso) return null
	const em = new Date(aviso.em)
	return `${aviso.peloLeitor ? 'Você' : aviso.por} avisou o Gerente em ${diaMes(em)} às ${hora(em)}.`
}

export function rotuloDoAvisar(aviso: Aviso): string {
	return aviso ? 'Avisar de novo' : 'Avisar o Gerente que o cliente quer desistir'
}

/** A nota do diálogo: com um aviso já mandado, o reaviso diz que manda outra notificação. */
export function notaDoReaviso(aviso: Aviso): string {
	if (!aviso) return 'O Gerente é avisado e decide o cancelamento. Nada muda na negociação agora.'
	return `O Gerente já foi avisado em ${diaMes(new Date(aviso.em))}. Um novo aviso manda outra notificação a ele.`
}

/** O aviso verde depois de enviar: antes, o diálogo fechava calado. */
export const avisoDaDesistencia = 'Aviso enviado. O Gerente decide o cancelamento.'

/** O aviso de desistência que o Gerente ainda não tratou (`avisoDeDesistencia` da A06, task 35). */
export interface AvisoPendente {
	motivo: string
	corretor: string
	/** Texto ISO no JSON da leitura. */
	avisadoEm: Date | string
}

/** "Marina Souza avisou em 22/09 que o cliente quer desistir: as parcelas não cabem." (task 35, A06). */
export function textoDoAvisoPendente(aviso: AvisoPendente | null | undefined): string | null {
	if (!aviso) return null
	const motivo = aviso.motivo.trim()
	const fim = /[.!?]$/.test(motivo) ? '' : '.'
	return `${aviso.corretor} avisou em ${diaMes(new Date(aviso.avisadoEm))} que o cliente quer desistir: ${motivo}${fim}`
}

/** O aviso verde depois do "Manter venda" (task 35). */
export const avisoDaVendaMantida = 'Venda mantida. O corretor foi avisado.'
