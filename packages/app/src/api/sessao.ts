import type { Cofre } from './cofre'
import { ErroDaApi } from './erros'

export type ParDeTokens = { token: string; refreshToken: string }

/**
 * O par de tokens do app. A renovação é **uma promessa só**: quem pede durante uma renovação espera a mesma. Duas
 * renovações com o mesmo refresh seriam reuso, e o reuso derruba todas as sessões do cliente na API (frente 1).
 *
 * Só `SESSAO_INVALIDA` apaga a sessão. Rede caída, 5xx ou limite de pedidos na renovação sobem como erro e o
 * refresh fica: a próxima tentativa usa o mesmo.
 */
export class Sessao {
	private token: string | null = null
	private renovando: Promise<string | null> | null = null

	constructor(
		private readonly cofre: Cofre,
		private readonly renovar: (refreshToken: string) => Promise<ParDeTokens>,
	) {}

	async entrar(par: ParDeTokens): Promise<void> {
		this.token = par.token
		await this.cofre.gravar(par.refreshToken)
	}

	tokenAtual(): string | null {
		return this.token
	}

	async temSessao(): Promise<boolean> {
		return this.token !== null || (await this.cofre.ler()) !== null
	}

	renovarUmaVez(): Promise<string | null> {
		this.renovando ??= this.executar().finally(() => {
			this.renovando = null
		})
		return this.renovando
	}

	/**
	 * O refresh do cofre, lido agora (outra aba pode ter girado): é o que o "Sair" encerra na API. Com uma renovação no
	 * ar, espera por ela: o refresh de antes já foi girado, encerrá-lo dá 401 e deixa vivo o novo, que a renovação ainda
	 * gravaria no cofre depois de apagado (achado pelo e2e da 31-E).
	 */
	async refreshGuardado(): Promise<string | null> {
		if (this.renovando) await this.renovando.catch(() => null)
		return this.cofre.ler()
	}

	async sair(): Promise<void> {
		this.token = null
		await this.cofre.apagar()
	}

	private async executar(): Promise<string | null> {
		// lido agora, e não guardado: outra aba pode ter girado o refresh
		const refresh = await this.cofre.ler()
		if (!refresh) {
			this.token = null
			return null
		}
		try {
			const par = await this.renovar(refresh)
			await this.entrar(par)
			return par.token
		} catch (erro) {
			if (erro instanceof ErroDaApi && erro.codigo === 'SESSAO_INVALIDA') {
				await this.sair()
				return null
			}
			throw erro
		}
	}
}
