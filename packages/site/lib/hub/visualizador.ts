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

interface Medida {
	largura: number
	altura: number
}

/**
 * O tamanho da imagem e da caixa que a contém. `rotate` não muda a caixa de layout: sem uma caixa
 * do tamanho da imagem já girada, o que sai para cima e para a esquerda fica fora da rolagem.
 * Com zoom 1, o documento ocupa a largura útil — em pé ou deitado.
 *
 * `proporcao` é altura ÷ largura do arquivo; `largura`, a largura útil do visualizador.
 */
export function caixaDaImagem(entrada: { largura: number; proporcao: number; zoom: number; graus: number }): {
	caixa: Medida
	imagem: Medida
} {
	const largura = entrada.largura * entrada.zoom
	if (entrada.graus % 180 === 0) {
		const altura = largura * entrada.proporcao
		return { caixa: { largura, altura }, imagem: { largura, altura } }
	}
	const alturaDeitada = largura / entrada.proporcao
	return {
		caixa: { largura, altura: alturaDeitada },
		imagem: { largura: alturaDeitada, altura: largura },
	}
}
