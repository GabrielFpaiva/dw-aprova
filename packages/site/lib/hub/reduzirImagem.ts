/**
 * O lado maior da foto do empreendimento que vai ao storage (24/11). As fotos subiam do jeito que saíam da câmera,
 * e o app do cliente as baixa pela rede do celular: 1200 px cobre o cartão do Explorar e o detalhe no iPhone em 3x.
 */
export const LADO_MAIOR_DA_FOTO = 1200
const QUALIDADE_DO_JPEG = 0.8

type Medida = { largura: number; altura: number }

/** A medida que cabe em `ladoMaior` na mesma proporção, ou `null` quando a foto já cabe. */
export function medidaReduzida({ largura, altura }: Medida, ladoMaior: number): Medida | null {
	const maior = Math.max(largura, altura)
	if (maior <= ladoMaior) return null
	const fator = ladoMaior / maior
	return { largura: Math.round(largura * fator), altura: Math.round(altura * fator) }
}

/** O que a redução usa do navegador; os testes passam um de mentira. */
export type AmbienteDaImagem = {
	lerImagem(arquivo: File): Promise<{ width: number; height: number; close(): void }>
	criarCanvas(
		largura: number,
		altura: number,
	): {
		contexto: Pick<CanvasRenderingContext2D, 'fillStyle' | 'fillRect' | 'drawImage'> | null
		gerar(): Promise<Blob | null>
	}
}

const navegador: AmbienteDaImagem = {
	lerImagem: arquivo => createImageBitmap(arquivo, { imageOrientation: 'from-image' }),
	criarCanvas: (largura, altura) => {
		const canvas = document.createElement('canvas')
		canvas.width = largura
		canvas.height = altura
		return {
			contexto: canvas.getContext('2d'),
			gerar: () => new Promise(r => canvas.toBlob(r, 'image/jpeg', QUALIDADE_DO_JPEG)),
		}
	},
}

/**
 * A foto reduzida a `LADO_MAIOR_DA_FOTO` em JPEG, antes de ir ao storage. JPEG, e não WebP: o canvas do Safari antigo
 * devolve PNG quando pedem WebP. O JPEG não tem transparência: o fundo é pintado de branco antes, senão a planta em PNG
 * transparente sairia sobre preto (revisão final). Qualquer falha, ou resultado maior que o original, devolve o arquivo
 * como veio: reduzir nunca impede o envio.
 */
export async function reduzirImagem(arquivo: File, ambiente: AmbienteDaImagem = navegador): Promise<File> {
	try {
		const imagem = await ambiente.lerImagem(arquivo)
		try {
			const medida = medidaReduzida({ largura: imagem.width, altura: imagem.height }, LADO_MAIOR_DA_FOTO)
			if (!medida) return arquivo
			const { contexto, gerar } = ambiente.criarCanvas(medida.largura, medida.altura)
			if (!contexto) return arquivo
			contexto.fillStyle = '#fff'
			contexto.fillRect(0, 0, medida.largura, medida.altura)
			contexto.drawImage(imagem as CanvasImageSource, 0, 0, medida.largura, medida.altura)
			const blob = await gerar()
			if (!blob || blob.size >= arquivo.size) return arquivo
			const nome = arquivo.name.replace(/\.[^.]+$/, '') || 'foto'
			return new File([blob], `${nome}.jpg`, { type: 'image/jpeg' })
		} finally {
			imagem.close()
		}
	} catch {
		return arquivo
	}
}

/**
 * Reduz uma foto de cada vez. Decodificada, a foto da câmera ocupa 50–100 MB: vinte juntas estouram a memória do Hub
 * no WebView do iPhone, que recarrega e perde o formulário (revisão final de 24/11). Os envios seguem em paralelo.
 */
export async function reduzirUmaPorVez(
	arquivos: File[],
	reduzir: (arquivo: File) => Promise<File> = arquivo => reduzirImagem(arquivo),
): Promise<File[]> {
	const prontas: File[] = []
	for (const arquivo of arquivos) prontas.push(await reduzir(arquivo))
	return prontas
}
