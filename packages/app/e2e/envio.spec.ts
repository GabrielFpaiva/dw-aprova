import { expect, test } from '@playwright/test'

/**
 * A foto do envio sai em pé (review do Codex na #293): o `reduzirNoCanvas` decodifica por um `<img>`, que aplica a
 * orientação do EXIF. A foto de teste tem 40 × 20 pixels deitados (metade esquerda azul, direita vermelha) e o EXIF
 * de orientação 6 (girar 90° no sentido horário): em pé, ela tem 20 × 40, com o azul em cima.
 *
 * No navegador de verdade, pelo módulo que o Vite serve: o `bun test` não decodifica imagem.
 */
const FOTO_DEITADA_COM_EXIF_6 =
	'/9j/4AAQSkZJRgABAQAAAQABAAD/4QAiRXhpZgAATU0AKgAAAAgAAQESAAMAAAABAAYAAAAAAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAAUACgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD4sooor+4z5o6vwL/y/f8AAP8A2aurrlPAv/L9/wAA/wDZq6uv4b8Sf+Sqxf8A25/6bgf2NwB/yTWF/wC3/wD05MKKKK/Mz9CPKaKKK/0wP89zq/Av/L9/wD/2auroor+G/En/AJKrF/8Abn/puB/Y3AH/ACTWF/7f/wDTkwooor8zP0I//9k='

test('a foto com orientação no EXIF vira um JPEG em pé, com a orientação aplicada aos pixels', async ({
	page,
}) => {
	await page.goto('/abertura')
	const r = await page.evaluate(async b64 => {
		const caminho = '/src/lib/envio.ts'
		const { reduzirNoCanvas } = await import(/* @vite-ignore */ caminho)
		const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0))
		const saida: Blob = await reduzirNoCanvas(new File([bytes], 'IMG_0001.JPG', { type: 'image/jpeg' }))
		// a saída não tem EXIF: o tamanho e os pixels que ela tem são os de verdade
		const bitmap = await createImageBitmap(saida, { imageOrientation: 'none' })
		const canvas = document.createElement('canvas')
		canvas.width = bitmap.width
		canvas.height = bitmap.height
		const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
		ctx.drawImage(bitmap, 0, 0)
		const [vermelho, , azul] = ctx.getImageData(2, 2, 1, 1).data
		return {
			tipo: saida.type,
			largura: bitmap.width,
			altura: bitmap.height,
			emCimaAzul: (azul ?? 0) > (vermelho ?? 0),
		}
	}, FOTO_DEITADA_COM_EXIF_6)
	expect(r).toEqual({ tipo: 'image/jpeg', largura: 20, altura: 40, emCimaAzul: true })
})
