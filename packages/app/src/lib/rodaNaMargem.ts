/**
 * A roda do mouse na margem (task 106.2, D-16). No computador o app é uma coluna de 488 no meio da janela, e a tela
 * rola por dentro dela, como no celular. O navegador só rola o que está sob o ponteiro: com o ponteiro na margem, fora
 * da coluna, a roda não rola nada. Este ouvinte repassa a roda ao contêiner que rola da tela atual (`[data-rola]`).
 * Só vale no gatilho do desktop (o mesmo de `estilos.css`) e só para o alvo fora do `#raiz`. As telas que rolam o
 * documento e o véu `fixed` do interesse já rolam sozinhos, e não têm `data-rola`.
 */
export const GATILHO_DO_DESKTOP = '(min-width: 768px) and (pointer: fine)'

type Conteiner = { clientHeight: number; scrollBy: (opcoes: { top: number }) => void }
type Media = {
	matches: boolean
	addEventListener: (tipo: 'change', f: () => void) => void
	removeEventListener: (tipo: 'change', f: () => void) => void
}
export type AlvoDaRoda = {
	janela: {
		matchMedia: (consulta: string) => Media
		addEventListener: (tipo: 'wheel', f: (e: WheelEvent) => void, opcoes: { passive: true }) => void
		removeEventListener: (tipo: 'wheel', f: (e: WheelEvent) => void) => void
	}
	documento: {
		getElementById: (id: string) => { contains: (n: Node | null) => boolean } | null
		querySelector: (seletor: string) => Conteiner | null
	}
}

const PIXELS_POR_LINHA = 16

/** `deltaMode`: 0 pixel, 1 linha, 2 página (a altura do contêiner). */
export function pixelsDaRoda(e: Pick<WheelEvent, 'deltaY' | 'deltaMode'>, alturaDoConteiner: number): number {
	if (e.deltaMode === 1) return e.deltaY * PIXELS_POR_LINHA
	if (e.deltaMode === 2) return e.deltaY * alturaDoConteiner
	return e.deltaY
}

/** Liga o ouvinte enquanto o gatilho vale e reage à troca dele. Devolve a função que desfaz tudo. */
export function instalarRodaNaMargem(
	janela: AlvoDaRoda['janela'],
	documento: AlvoDaRoda['documento'],
): () => void {
	const media = janela.matchMedia(GATILHO_DO_DESKTOP)
	const aoRodar = (e: WheelEvent) => {
		if (e.deltaY === 0) return
		if (documento.getElementById('raiz')?.contains(e.target as Node | null)) return
		const conteiner = documento.querySelector('[data-rola]')
		if (!conteiner) return
		conteiner.scrollBy({ top: pixelsDaRoda(e, conteiner.clientHeight) })
	}
	let ligado = false
	const sincronizar = () => {
		if (media.matches && !ligado) janela.addEventListener('wheel', aoRodar, { passive: true })
		else if (!media.matches && ligado) janela.removeEventListener('wheel', aoRodar)
		ligado = media.matches
	}
	sincronizar()
	media.addEventListener('change', sincronizar)
	return () => {
		media.removeEventListener('change', sincronizar)
		if (ligado) janela.removeEventListener('wheel', aoRodar)
		ligado = false
	}
}
