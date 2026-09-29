import { useEffect, useRef } from 'react'

/**
 * Foco no primeiro campo inválido (anexo B da supertask de 29/09, item 68). Ao salvar com erro, a tela
 * marca os campos com `aria-invalid` (`Campo`, `CampoDeEscolha`); o foco vai ao primeiro deles, e o
 * leitor de tela lê o campo e, pelo `aria-describedby`, o erro.
 */

export const SELETOR_INVALIDO = '[aria-invalid="true"]'

/**
 * `chave` resume os campos com erro (os nomes, em ordem). Foca quando ela muda para um conjunto
 * não vazio: não ao montar (a story com erro fixo não ganha anel de foco na régua) nem quando os
 * erros somem enquanto a pessoa corrige.
 */
export function deveFocar(anterior: string, atual: string): boolean {
	return atual !== '' && atual !== anterior
}

export function focarPrimeiroInvalido(raiz: {
	querySelector(seletor: string): { focus(): void } | null
}): boolean {
	const campo = raiz.querySelector(SELETOR_INVALIDO)
	if (!campo) return false
	campo.focus()
	return true
}

/** Liga o foco à troca de `chave` (ver `deveFocar`). O primeiro render não conta. */
export function useFocoNoPrimeiroInvalido(chave: string) {
	const anterior = useRef(chave)
	useEffect(() => {
		const antes = anterior.current
		anterior.current = chave
		if (deveFocar(antes, chave)) focarPrimeiroInvalido(document)
	}, [chave])
}
