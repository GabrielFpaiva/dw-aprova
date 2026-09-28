/**
 * O visualizador de documento (C03; depois a B09). A imagem é desenhada por nós, com zoom e giro;
 * o PDF vai para o leitor do navegador, que já tem os dois. Os tipos são os que a API aceita no
 * anexo (`CONTENT_TYPES_DOCUMENTO`).
 */
export type Visualizacao = 'imagem' | 'pdf'

export function comoVisualizar(contentType: string): Visualizacao | null {
	if (contentType === 'application/pdf') return 'pdf'
	if (contentType === 'image/png' || contentType === 'image/jpeg' || contentType === 'image/jpg')
		return 'imagem'
	return null
}

export const ZOOM_MINIMO = 0.5
export const ZOOM_MAXIMO = 3
const PASSO = 0.25

export const aproximar = (zoom: number) => Math.min(ZOOM_MAXIMO, zoom + PASSO)
export const afastar = (zoom: number) => Math.max(ZOOM_MINIMO, zoom - PASSO)
export const girar = (graus: number) => (graus + 90) % 360
