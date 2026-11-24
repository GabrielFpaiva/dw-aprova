import { describe, expect, it } from 'bun:test'
import { type Cofre, ErroDoCofre } from './cofre'
import { ErroDaApi, ErroDeRede } from './erros'
import { Sessao } from './sessao'

function cofreEmMemoria(inicial: string | null = null): Cofre & { valor: string | null } {
	return {
		valor: inicial,
		async ler() {
			return this.valor
		},
		async gravar(v) {
			this.valor = v
		},
		async apagar() {
			this.valor = null
		},
	}
}

describe('Sessao', () => {
	it('dois pedidos com o token vencido fazem uma renovação só', async () => {
		let chamadas = 0
		const cofre = cofreEmMemoria('r1')
		const sessao = new Sessao(cofre, async () => {
			chamadas++
			await new Promise(r => setTimeout(r, 10))
			return { token: 't2', refreshToken: 'r2' }
		})
		const [a, b] = await Promise.all([sessao.renovarUmaVez(), sessao.renovarUmaVez()])
		expect([a, b]).toEqual(['t2', 't2'])
		expect(chamadas).toBe(1)
		expect(cofre.valor).toBe('r2')
	})

	it('lê o refresh do cofre na hora de renovar: outra aba pode ter trocado', async () => {
		const cofre = cofreEmMemoria('r1')
		const usados: string[] = []
		const sessao = new Sessao(cofre, async refresh => {
			usados.push(refresh)
			return { token: 't', refreshToken: `${refresh}+` }
		})
		cofre.valor = 'r-da-outra-aba'
		await sessao.renovarUmaVez()
		expect(usados).toEqual(['r-da-outra-aba'])
	})

	it('depois de entrar, a renovação manda o refresh que está no cofre agora, não o que entrou (RF1)', async () => {
		const cofre = cofreEmMemoria(null)
		const usados: string[] = []
		const sessao = new Sessao(cofre, async refresh => {
			usados.push(refresh)
			return { token: 't4', refreshToken: 'r4' }
		})
		await sessao.entrar({ token: 't2', refreshToken: 'r2' })
		// outra aba renovou e girou o refresh
		cofre.valor = 'r3'
		await sessao.renovarUmaVez()
		expect(usados).toEqual(['r3'])
	})

	it('duas renovações seguidas leem o cofre cada uma: o refresh não fica guardado da primeira leitura', async () => {
		const cofre = cofreEmMemoria('r1')
		const usados: string[] = []
		const sessao = new Sessao(cofre, async refresh => {
			usados.push(refresh)
			return { token: 't', refreshToken: `${refresh}+` }
		})
		await sessao.renovarUmaVez()
		cofre.valor = 'r-da-outra-aba'
		await sessao.renovarUmaVez()
		expect(usados).toEqual(['r1', 'r-da-outra-aba'])
	})

	it('SESSAO_INVALIDA apaga a sessão e devolve null', async () => {
		const cofre = cofreEmMemoria('r1')
		const sessao = new Sessao(cofre, async () => {
			throw new ErroDaApi(401, 'SESSAO_INVALIDA')
		})
		expect(await sessao.renovarUmaVez()).toBeNull()
		expect(cofre.valor).toBeNull()
		expect(await sessao.temSessao()).toBe(false)
	})

	it('erro de rede na renovação não apaga a sessão', async () => {
		const cofre = cofreEmMemoria('r1')
		const sessao = new Sessao(cofre, async () => {
			throw new ErroDeRede()
		})
		await expect(sessao.renovarUmaVez()).rejects.toBeInstanceOf(ErroDeRede)
		expect(cofre.valor).toBe('r1')
	})

	it('outro erro da API na renovação (5xx, limite) também não apaga a sessão', async () => {
		const cofre = cofreEmMemoria('r1')
		const sessao = new Sessao(cofre, async () => {
			throw new ErroDaApi(429, 'MUITAS_REQUISICOES')
		})
		await expect(sessao.renovarUmaVez()).rejects.toBeInstanceOf(ErroDaApi)
		expect(cofre.valor).toBe('r1')
	})

	it('sem refresh guardado, não há sessão e não chama a API', async () => {
		let chamou = false
		const sessao = new Sessao(cofreEmMemoria(), async () => {
			chamou = true
			return { token: 't', refreshToken: 'r' }
		})
		expect(await sessao.renovarUmaVez()).toBeNull()
		expect(chamou).toBe(false)
	})

	it('depois de uma renovação terminada, a próxima chama de novo', async () => {
		let chamadas = 0
		const sessao = new Sessao(cofreEmMemoria('r1'), async () => {
			chamadas++
			return { token: `t${chamadas}`, refreshToken: `r${chamadas + 1}` }
		})
		await sessao.renovarUmaVez()
		await sessao.renovarUmaVez()
		expect(chamadas).toBe(2)
	})

	it('refreshGuardado lê o cofre na hora', async () => {
		const cofre = cofreEmMemoria('r1')
		const sessao = new Sessao(cofre, async () => ({ token: 't', refreshToken: 'r2' }))
		expect(await sessao.refreshGuardado()).toBe('r1')
		cofre.valor = 'r9'
		expect(await sessao.refreshGuardado()).toBe('r9')
	})

	/**
	 * Achado pelo e2e da 31-E: o "Sair" logo depois de abrir o app (a renovação ainda no ar) encerrava na API o refresh
	 * velho, que a renovação já tinha girado; a API dava 401, o app apagava o cofre, e a renovação, ao voltar, gravava o
	 * refresh novo de volta. A sessão seguia viva na API, e no aparelho.
	 */
	it('refreshGuardado espera a renovação que está no ar e devolve o refresh que ela gravou', async () => {
		const cofre = cofreEmMemoria('r1')
		let responder!: (par: { token: string; refreshToken: string }) => void
		const sessao = new Sessao(
			cofre,
			() =>
				new Promise(r => {
					responder = r
				}),
		)
		const renovacao = sessao.renovarUmaVez()
		const guardado = sessao.refreshGuardado()
		await Promise.resolve()
		responder({ token: 't2', refreshToken: 'r2' })
		await renovacao
		expect(await guardado).toBe('r2')
	})

	it('refreshGuardado depois de uma renovação que falhou lê o cofre como está', async () => {
		const cofre = cofreEmMemoria('r1')
		const sessao = new Sessao(cofre, () => Promise.reject(new ErroDeRede()))
		const renovacao = sessao.renovarUmaVez().catch(() => null)
		expect(await sessao.refreshGuardado()).toBe('r1')
		await renovacao
	})

	/**
	 * Review da #302 (Codex e revisor): uma leitura com 401 durante o encerramento renovava pelo refresh que ainda estava
	 * no cofre, e a renovação, ao voltar, gravava o refresh novo depois do "Sair".
	 */
	it('a renovação que começa depois do refreshParaSair não grava nada no cofre', async () => {
		const cofre = cofreEmMemoria('r1')
		let responder!: (par: { token: string; refreshToken: string }) => void
		const sessao = new Sessao(
			cofre,
			() =>
				new Promise(r => {
					responder = r
				}),
		)
		expect(await sessao.refreshParaSair()).toBe('r1')
		const renovacao = sessao.renovarUmaVez()
		await Promise.resolve()
		await Promise.resolve()
		responder({ token: 't2', refreshToken: 'r2' })
		expect(await renovacao).toBeNull()
		expect(cofre.valor).toBe('r1')
		expect(sessao.tokenAtual()).toBeNull()
	})

	it('quem entra de novo depois do "Sair" volta a renovar e gravar', async () => {
		const cofre = cofreEmMemoria('r1')
		const sessao = new Sessao(cofre, async () => ({ token: 't3', refreshToken: 'r3' }))
		await sessao.refreshParaSair()
		await sessao.sair()
		await sessao.entrar({ token: 't2', refreshToken: 'r2' })
		expect(await sessao.renovarUmaVez()).toBe('t3')
		expect(cofre.valor).toBe('r3')
	})

	it('cofre que não lê (ErroDoCofre) sobe o erro e não apaga o refresh', async () => {
		let apagou = false
		const cofre: Cofre = {
			ler: async () => {
				throw new ErroDoCofre()
			},
			gravar: async () => {},
			apagar: async () => {
				apagou = true
			},
		}
		const sessao = new Sessao(cofre, async () => ({ token: 't', refreshToken: 'r' }))
		await expect(sessao.renovarUmaVez()).rejects.toBeInstanceOf(ErroDoCofre)
		await expect(sessao.temSessao()).rejects.toBeInstanceOf(ErroDoCofre)
		expect(apagou).toBe(false)
	})

	it('renovou e a gravação falhou: devolve o token e a próxima renovação usa o refresh novo', async () => {
		const cofre = cofreQueNaoGrava('r1')
		const usados: string[] = []
		let n = 1
		const sessao = new Sessao(cofre, async refresh => {
			usados.push(refresh)
			n++
			return { token: `t${n}`, refreshToken: `r${n}` }
		})
		expect(await sessao.renovarUmaVez()).toBe('t2')
		expect(await sessao.renovarUmaVez()).toBe('t3')
		expect(usados).toEqual(['r1', 'r2'])
	})

	it('o refresh pendente vai para o cofre quando o cofre volta a gravar', async () => {
		const cofre = cofreQueNaoGrava('r1')
		const sessao = new Sessao(cofre, async () => ({ token: 't2', refreshToken: 'r2' }))
		await sessao.renovarUmaVez()
		cofre.quebrado = false
		await sessao.renovarUmaVez()
		expect(cofre.valor).toBe('r2')
	})

	it('entrar com a gravação falhando mantém a sessão, e o "Sair" encerra o refresh pendente', async () => {
		const cofre = cofreQueNaoGrava(null)
		const sessao = new Sessao(cofre, async () => ({ token: 't2', refreshToken: 'r2' }))
		await sessao.entrar({ token: 't1', refreshToken: 'r1' })
		expect(sessao.tokenAtual()).toBe('t1')
		expect(await sessao.temSessao()).toBe(true)
		expect(await sessao.refreshParaSair()).toBe('r1')
	})

	it('"Sair" esquece o refresh pendente', async () => {
		const cofre = cofreQueNaoGrava(null)
		const sessao = new Sessao(cofre, async () => ({ token: 't2', refreshToken: 'r2' }))
		await sessao.entrar({ token: 't1', refreshToken: 'r1' })
		await sessao.sair()
		expect(await sessao.temSessao()).toBe(false)
	})
})

function cofreQueNaoGrava(inicial: string | null): Cofre & { valor: string | null; quebrado: boolean } {
	return {
		valor: inicial,
		quebrado: true,
		async ler() {
			return this.valor
		},
		async gravar(v) {
			if (this.quebrado) throw new ErroDoCofre()
			this.valor = v
		},
		async apagar() {
			this.valor = null
		},
	}
}
