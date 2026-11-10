const CHAVE = 'dw-video-visto'

/** Evento que o botão do Hero dispara para reabrir o vídeo. */
export const EVENTO_ABRIR_VIDEO = 'dw-video-abrir'

// Storage pode lançar (modo privado): sem flag, o vídeo só abre de novo, nada quebra.
export function lerVisto(armazem?: Pick<Storage, 'getItem'>): boolean {
	try {
		return (armazem ?? localStorage).getItem(CHAVE) === '1'
	} catch {
		return false
	}
}

export function gravarVisto(armazem?: Pick<Storage, 'setItem'>): void {
	try {
		;(armazem ?? localStorage).setItem(CHAVE, '1')
	} catch {}
}
