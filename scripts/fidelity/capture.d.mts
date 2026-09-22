// Tipos de capture.mjs, que é JavaScript puro para rodar também no Node (ver o cabeçalho de lá).
import type { BrowserType } from 'playwright'
import type { FidelityKind } from './discovery'

export interface Trabalho {
	storyId: string
	kind: FidelityKind
	frame: { width: number; height: number }
	out: string
}

export interface Resultado {
	storyId: string
	rawInteractive?: string[]
	error?: string
}

export function capturar(
	chromium: BrowserType,
	pedido: { baseUrl: string; selector: string | null; trabalhos: Trabalho[] },
): Promise<Resultado[]>
