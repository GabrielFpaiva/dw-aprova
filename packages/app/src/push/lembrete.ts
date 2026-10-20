const CHAVE = 'dw.push.perguntado'
type Armazenamento = Pick<Storage, 'getItem' | 'setItem'>

/** "Já perguntamos do aviso": guardado no aparelho. Aba anônima ou cota cheia só fazem perguntar de novo. */
export function criarLembrete(
	armazenamento: Armazenamento | null = typeof localStorage === 'undefined' ? null : localStorage,
) {
	return {
		perguntado(): boolean {
			try {
				return armazenamento?.getItem(CHAVE) === '1'
			} catch {
				return false
			}
		},
		marcar(): void {
			try {
				armazenamento?.setItem(CHAVE, '1')
			} catch {
				// sem armazenamento, a pergunta volta na próxima execução
			}
		},
	}
}

export type Lembrete = ReturnType<typeof criarLembrete>
