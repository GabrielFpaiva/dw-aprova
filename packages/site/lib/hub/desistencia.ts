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
