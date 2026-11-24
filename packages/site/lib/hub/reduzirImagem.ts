/**
 * O lado maior da foto do empreendimento que vai ao storage (24/11). As fotos subiam do jeito que saíam da câmera
 * (180–520 kB, ~1086×1448 e maiores), e o app do cliente as baixa pela rede do celular: 1200 px cobre o cartão do
 * Explorar e o detalhe no iPhone em 3x.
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

/**
 * A foto reduzida a `LADO_MAIOR_DA_FOTO` em JPEG, antes de ir ao storage. JPEG, e não WebP: o canvas do Safari antigo
 * devolve PNG quando pedem WebP. Qualquer falha (navegador sem `createImageBitmap`, imagem que não decodifica) ou
 * resultado maior que o original devolve o arquivo como veio: reduzir nunca impede o envio.
 */
export async function reduzirImagem(arquivo: File): Promise<File> {
	try {
		const bitmap = await createImageBitmap(arquivo)
		const medida = medidaReduzida({ largura: bitmap.width, altura: bitmap.height }, LADO_MAIOR_DA_FOTO)
		if (!medida) {
			bitmap.close()
			return arquivo
		}
		const canvas = document.createElement('canvas')
		canvas.width = medida.largura
		canvas.height = medida.altura
		const contexto = canvas.getContext('2d')
		if (!contexto) return arquivo
		contexto.drawImage(bitmap, 0, 0, medida.largura, medida.altura)
		bitmap.close()
		const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/jpeg', QUALIDADE_DO_JPEG))
		if (!blob || blob.size >= arquivo.size) return arquivo
		const nome = arquivo.name.replace(/\.[^.]+$/, '') || 'foto'
		return new File([blob], `${nome}.jpg`, { type: 'image/jpeg' })
	} catch {
		return arquivo
	}
}
