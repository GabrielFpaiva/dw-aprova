/** Onde o refresh token (30 dias) mora. O token curto (30 min) fica só em memória, na `Sessao`. */
export interface Cofre {
	ler(): Promise<string | null>
	gravar(valor: string): Promise<void>
	apagar(): Promise<void>
}

const CHAVE = 'dw.refresh'
type Armazenamento = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/**
 * Na web, o `localStorage`. Exposto a XSS: por isso a CSP rígida no `vercel.json` (spec, "Risco do localStorage").
 * Lido a cada renovação, nunca guardado em memória: outra aba pode ter girado o refresh.
 */
export function cofreDoNavegador(
	armazenamento: Armazenamento | null = typeof localStorage === 'undefined' ? null : localStorage,
): Cofre {
	return {
		async ler() {
			try {
				return armazenamento?.getItem(CHAVE) ?? null
			} catch {
				return null
			}
		},
		async gravar(valor) {
			try {
				armazenamento?.setItem(CHAVE, valor)
			} catch {
				// aba anônima ou cota cheia: a sessão vale até fechar a aba
			}
		},
		async apagar() {
			try {
				armazenamento?.removeItem(CHAVE)
			} catch {
				// idem
			}
		},
	}
}

/** O pedaço do plugin de armazenamento seguro que o cofre usa (`@aparajita/capacitor-secure-storage`). */
export type PluginSeguro = {
	get(chave: string): Promise<unknown>
	set(chave: string, valor: string): Promise<void>
	remove(chave: string): Promise<unknown>
}

/**
 * No Android, o Keystore pelo plugin. Como no navegador, a falha do plugin (chave ausente, Keystore indisponível)
 * vira "sem sessão" e nunca derruba a guarda: o pior caso é entrar de novo pelo CPF.
 */
export function cofreSeguro(plugin: PluginSeguro): Cofre {
	return {
		async ler() {
			try {
				const valor = await plugin.get(CHAVE)
				return typeof valor === 'string' ? valor : null
			} catch {
				return null
			}
		},
		async gravar(valor) {
			try {
				await plugin.set(CHAVE, valor)
			} catch {
				// a sessão vale até fechar o app
			}
		},
		async apagar() {
			try {
				await plugin.remove(CHAVE)
			} catch {
				// idem
			}
		},
	}
}
