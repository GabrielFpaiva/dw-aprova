import { useSyncExternalStore } from 'react'

/** A preferência do aparelho por menos movimento: o carrossel da 01 (task 113) e a troca de tela (task 111). */
const MOVIMENTO_REDUZIDO = '(prefers-reduced-motion: reduce)'

/** Lida na hora: a troca de tela pergunta a cada navegação. Fora do navegador, não. */
export function movimentoReduzidoAgora(): boolean {
	return typeof window !== 'undefined' && window.matchMedia?.(MOVIMENTO_REDUZIDO).matches === true
}

function assinarMovimento(avisar: () => void): () => void {
	const consulta = window.matchMedia?.(MOVIMENTO_REDUZIDO)
	consulta?.addEventListener('change', avisar)
	return () => consulta?.removeEventListener('change', avisar)
}

/** A mesma preferência numa tela aberta, que acompanha a troca dela no aparelho. Fora do navegador, não. */
export function useMovimentoReduzido(): boolean {
	return useSyncExternalStore(assinarMovimento, movimentoReduzidoAgora, () => false)
}
