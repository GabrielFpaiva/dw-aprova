'use client'

import { createContext, useContext } from 'react'

/**
 * Se a tela está montada debaixo da splash (o F5, no `QuadroDoHub`). Ali ela é invisível e inerte:
 * o que precisa de foco, como o diálogo aberto pelo endereço (`?registrar=1` da A15), espera a splash
 * sair para pegá-lo, e o teclado da página não age sobre o que ninguém vê.
 */
export const CobertoContext = createContext(false)

export function useCoberto(): boolean {
	return useContext(CobertoContext)
}
