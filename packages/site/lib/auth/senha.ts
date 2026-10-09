/**
 * O tamanho da senha do convite, como a API (`AceitarConvite`) confere: de 12 a 72 caracteres e no
 * máximo 72 bytes em UTF-8, o teto do bcrypt no Auth (task 40). Acento ocupa 2 bytes, e emoji, 4: uma
 * senha de 72 caracteres com acento passava na tela e não cabia no Auth.
 */
const MINIMO = 12
const MAXIMO = 72

export function senhaCabeNoLimite(senha: string): boolean {
	return new TextEncoder().encode(senha).length <= MAXIMO
}

/** O texto do campo para a senha fora do tamanho; `null` quando ela cabe. */
export function erroDoTamanhoDaSenha(senha: string): string | null {
	if (senha.length < MINIMO) return `A senha precisa ter pelo menos ${MINIMO} caracteres.`
	// acima do teto, a API recusava e a tela dizia "pelo menos 12" a quem tinha digitado demais
	if (senha.length > MAXIMO) return `A senha pode ter no máximo ${MAXIMO} caracteres.`
	if (!senhaCabeNoLimite(senha))
		return 'A senha passou do tamanho máximo. Letras com acento e emojis ocupam mais espaço: use uma senha um pouco mais curta.'
	return null
}
