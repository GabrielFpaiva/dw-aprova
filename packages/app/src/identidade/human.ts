import { CAMERA_NEGADA, escuro, PRAZO_DA_SELFIE_MS, selfieViva } from './conferencia'

/** A foto do documento pronta para a API (JPEG em base64) e o que a Human achou nela. */
export type FotoDoDocumento = { base64: string; previa: string; rostos: number; vetor: number[] | null }

/** O que a selfie mediu. A selfie em si nunca sai daqui (anti-objetivo da spec). */
export type Selfie = { piscou: boolean; antispoof: number; liveness: number; vetor: number[] | null }

export type ConferidorDeRosto = {
	lerDocumento(arquivo: Blob): Promise<FotoDoDocumento>
	/** Liga a câmera da frente no vídeo e mede até a piscada viva ou o prazo. Câmera negada: erro `CAMERA_NEGADA`. */
	acompanharSelfie(
		video: HTMLVideoElement,
		sinal: AbortSignal,
		aoQuadro: (q: { escuro: boolean }) => void,
	): Promise<Selfie>
	similaridade(a: number[], b: number[]): number
}

/** As fotos do documento vão em JPEG, com o lado maior em 1600 px (spec, teto de 2 MB na API). */
const LADO_MAIOR = 1600
const QUALIDADE = 0.85
/** Quadros na média das notas: um quadro bom sozinho não aprova a selfie. */
const JANELA = 10

const media = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)

function paraBase64(blob: Blob): Promise<string> {
	return new Promise((resolver, falhar) => {
		const leitor = new FileReader()
		leitor.onload = () => resolver(String(leitor.result).split(',')[1] ?? '')
		leitor.onerror = () => falhar(leitor.error)
		leitor.readAsDataURL(blob)
	})
}

/**
 * A borda da Human (`@vladmandic/human`, D-3): carrega a biblioteca e os cinco modelos (servidos pelo próprio app em
 * `/modelos/`, plugin do `vite.config.ts`) só quando a identidade abre. Sem teste: quem decide é `conferencia.ts`.
 */
export async function carregarHuman(): Promise<ConferidorDeRosto> {
	const { Human } = await import('@vladmandic/human')
	const human = new Human({
		modelBasePath: `${import.meta.env.BASE_URL}modelos/`,
		debug: false,
		// sem aquecimento: ele faz `fetch('data:…')`, a CSP do app web bloqueia, e a promessa da Human nunca termina
		warmup: 'none',
		// cada quadro medido de novo: com o cache, a piscada some entre dois quadros parecidos
		cacheSensitivity: 0,
		face: {
			enabled: true,
			detector: { rotation: true, return: false, maxDetected: 3, minConfidence: 0.3 },
			mesh: { enabled: true },
			iris: { enabled: false },
			description: { enabled: true },
			emotion: { enabled: false },
			antispoof: { enabled: true },
			liveness: { enabled: true },
		},
		body: { enabled: false },
		hand: { enabled: false },
		object: { enabled: false },
		segmentation: { enabled: false },
		gesture: { enabled: true },
	})
	await human.load()
	// o modelo que não baixou (4G caindo) não falha o `load`: confere cada um, e zera a Human para a próxima baixar de novo
	if (human.models.stats().modelStats.some(m => !m.loaded)) {
		human.reset()
		throw new Error('modelos da Human incompletos')
	}

	return {
		async lerDocumento(arquivo) {
			const bitmap = await createImageBitmap(arquivo)
			const escala = Math.min(1, LADO_MAIOR / Math.max(bitmap.width, bitmap.height))
			const canvas = document.createElement('canvas')
			canvas.width = Math.round(bitmap.width * escala)
			canvas.height = Math.round(bitmap.height * escala)
			canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
			bitmap.close()
			const jpeg = await new Promise<Blob>((resolver, falhar) =>
				canvas.toBlob(b => (b ? resolver(b) : falhar(new Error('jpeg'))), 'image/jpeg', QUALIDADE),
			)
			const { face } = await human.detect(canvas)
			// o maior rosto: o da foto principal, e não o da foto fantasma da CIN
			const [maior] = [...face].sort((a, b) => b.box[2] * b.box[3] - a.box[2] * a.box[3])
			return {
				base64: await paraBase64(jpeg),
				previa: URL.createObjectURL(jpeg),
				rostos: face.length,
				vetor: maior?.embedding ?? null,
			}
		},

		async acompanharSelfie(video, sinal, aoQuadro) {
			let camera: MediaStream
			try {
				camera = await navigator.mediaDevices.getUserMedia({
					video: { facingMode: 'user', width: { ideal: 1280 } },
					audio: false,
				})
			} catch (causa) {
				throw Object.assign(new Error('câmera indisponível', { cause: causa }), { name: CAMERA_NEGADA })
			}
			try {
				video.srcObject = camera
				await video.play()
				const amostra = document.createElement('canvas')
				amostra.width = 16
				amostra.height = 16
				const pincel = amostra.getContext('2d', { willReadFrequently: true })
				const reais: number[] = []
				const vivos: number[] = []
				let piscou = false
				let fechados = false
				let abertosDesde = performance.now()
				let vetor: number[] | null = null
				const fim = Date.now() + PRAZO_DA_SELFIE_MS
				const medida = (): Selfie => ({ piscou, antispoof: media(reais), liveness: media(vivos), vetor })
				while (Date.now() < fim) {
					await new Promise(r => requestAnimationFrame(r))
					if (sinal.aborted) throw new DOMException('a tela saiu', 'AbortError')
					if (video.readyState < 2 || !pincel) continue
					// a claridade antes de medir (spike: a pouca luz derrubou a similaridade de 0,6 para 0,42)
					pincel.drawImage(video, 0, 0, 16, 16)
					const px = pincel.getImageData(0, 0, 16, 16).data
					let brilho = 0
					for (let i = 0; i < px.length; i += 4)
						brilho += 0.299 * (px[i] ?? 0) + 0.587 * (px[i + 1] ?? 0) + 0.114 * (px[i + 2] ?? 0)
					const semLuz = escuro(brilho / (px.length / 4) / 255)
					aoQuadro({ escuro: semLuz })
					if (semLuz) continue
					const { face, gesture } = await human.detect(video)
					const rosto = face[0]
					if (!rosto) continue
					// a piscada de verdade fecha os dois olhos no mesmo quadro, depois de 300 ms abertos (spike)
					const olhos = gesture.filter(g => 'face' in g && g.gesture.startsWith('blink')).length
					const agora = performance.now()
					if (olhos >= 2) {
						if (!fechados && agora - abertosDesde >= 300) piscou = true
						fechados = true
					} else if (olhos === 0) {
						if (fechados) abertosDesde = agora
						fechados = false
						if (rosto.embedding?.length) vetor = rosto.embedding
					}
					reais.push(rosto.real ?? 0)
					vivos.push(rosto.live ?? 0)
					if (reais.length > JANELA) reais.shift()
					if (vivos.length > JANELA) vivos.shift()
					if (reais.length === JANELA && vetor && selfieViva(medida())) return medida()
				}
				return medida()
			} finally {
				for (const trilha of camera.getTracks()) trilha.stop()
				video.srcObject = null
			}
		},

		similaridade: (a, b) => human.match.similarity(a, b),
	}
}
