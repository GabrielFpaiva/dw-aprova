/** Onde o refresh token (30 dias) mora. O token curto (30 min) fica só em memória, na `Sessao`. */
export interface Cofre {
	ler(): Promise<string | null>
	gravar(valor: string): Promise<void>
	apagar(): Promise<void>
}

const CHAVE = 'dw.refresh'

/** O cofre não respondeu (Keychain ou Keystore indisponível). Não é "sem sessão": o refresh pode estar lá. */
export class ErroDoCofre extends Error {
	constructor(causa?: unknown) {
		super('cofre', { cause: causa })
		this.name = 'ErroDoCofre'
	}
}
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

const TENTATIVAS_DE_GRAVAR = 3
const esperar = (ms: number) => new Promise(r => setTimeout(r, ms))

/**
 * No Android o Keystore, no iPhone o Keychain, pelo plugin. Chave ausente é `get` que resolve `null` ("sem sessão").
 * Plugin que lança **não** é "sem sessão" (queixa de 24/11: tratar assim mandava o cliente de volta ao CPF): a leitura
 * lança `ErroDoCofre` e a tela oferece tentar de novo. A gravação tenta 3 vezes antes de lançar; quem chama guarda o
 * refresh em memória (`Sessao`).
 */
export function cofreSeguro(plugin: PluginSeguro): Cofre {
	return {
		async ler() {
			let valor: unknown
			try {
				valor = await plugin.get(CHAVE)
			} catch (erro) {
				throw new ErroDoCofre(erro)
			}
			return typeof valor === 'string' ? valor : null
		},
		async gravar(valor) {
			for (let tentativa = 1; ; tentativa++) {
				try {
					await plugin.set(CHAVE, valor)
					return
				} catch (erro) {
					if (tentativa >= TENTATIVAS_DE_GRAVAR) throw new ErroDoCofre(erro)
					await esperar(50 * tentativa)
				}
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
