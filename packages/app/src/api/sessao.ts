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
	/**
	 * O "Sair" começou (`refreshParaSair`): nenhuma renovação grava mais, a começada antes ou depois (review da #302). Só
	 * uma entrada nova (`entrar`) a reabre; a `geracao` impede que a renovação da sessão de antes grave na nova.
	 */
	private encerrando = false
	private geracao = 0
	/**
	 * O refresh que a API já deu e o cofre não aceitou (Keychain ocupado): vale mais que o do cofre, que a API já
	 * girou. A próxima renovação o usa e tenta gravá-lo de novo (queixa de 24/11: o refresh velho virava reuso).
	 */
	private pendente: string | null = null

	constructor(
		private readonly cofre: Cofre,
		private readonly renovar: (refreshToken: string) => Promise<ParDeTokens>,
	) {}

	async entrar(par: ParDeTokens): Promise<void> {
		this.encerrando = false
		this.token = par.token
		await this.guardar(par.refreshToken)
	}

	/** Grava no cofre; se o cofre falhar, o refresh fica pendente em memória e a sessão segue. */
	private async guardar(refresh: string): Promise<void> {
		this.pendente = refresh
		try {
			await this.cofre.gravar(refresh)
			if (this.pendente === refresh) this.pendente = null
		} catch {
			// fica o pendente: a próxima renovação o usa e grava de novo
		}
	}

	/** Sem `async`: a leitura do cofre leva os mesmos passos de antes (a ordem do "Sair" com a renovação no ar). */
	private refreshAtual(): Promise<string | null> {
		return this.pendente !== null ? Promise.resolve(this.pendente) : this.cofre.ler()
	}

	/** A renovação grava só se a sessão dela segue: nem "Sair" no meio, nem outra entrada depois. */
	private async gravarRenovacao(geracao: number, par: ParDeTokens): Promise<boolean> {
		if (this.encerrando || geracao !== this.geracao) return false
		this.token = par.token
		await this.guardar(par.refreshToken)
		return true
	}

	tokenAtual(): string | null {
		return this.token
	}

	async temSessao(): Promise<boolean> {
		return this.token !== null || (await this.refreshAtual()) !== null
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
		return this.refreshAtual()
	}

	/**
	 * O refresh que o "Sair" encerra, e o fim das renovações desta sessão: a que começar daqui em diante (uma leitura com
	 * 401 enquanto o encerramento está no ar) não grava o refresh novo no cofre depois do "Sair" (review da #302). Entre
	 * abas do navegador, o cofre é dividido e isto não cobre; no APK há uma aba só.
	 */
	async refreshParaSair(): Promise<string | null> {
		const refresh = await this.refreshGuardado()
		this.encerrando = true
		this.geracao++
		return refresh
	}

	async sair(): Promise<void> {
		this.token = null
		this.pendente = null
		await this.cofre.apagar()
	}

	private async executar(): Promise<string | null> {
		// lido agora, e não guardado: outra aba pode ter girado o refresh
		const geracao = this.geracao
		const refresh = await this.refreshAtual()
		if (!refresh) {
			this.token = null
			return null
		}
		try {
			const par = await this.renovar(refresh)
			if (!(await this.gravarRenovacao(geracao, par))) return null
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
