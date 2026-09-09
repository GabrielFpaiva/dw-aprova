import { describe, expect, it } from 'bun:test'
import { Hono } from 'hono'
import type { HonoEnv } from '../HonoEnv'
import { ContadorDeJanelas, criarRateLimit, type RateLimitOptions } from './RateLimit'

/**
 * O relógio é injetado em vez de dormir: a janela default é de um minuto, e um teste que
 * espera a janela virar de verdade custaria um minuto para provar uma subtração.
 */
function relogio(inicio = 1_700_000_000_000) {
	let momento = inicio
	return {
		agora: () => momento,
		avancar: (ms: number) => {
			momento += ms
		},
	}
}

/**
 * O endereço do socket vem de um header só do teste. Em produção ele vem do `getConnInfo`
 * do Bun; aqui `app.request()` não tem servidor por trás, e o que importa provar é a
 * precedência entre as duas fontes, não como o Bun descobre o peer.
 */
function app(opcoes: RateLimitOptions = {}) {
	const hono = new Hono<HonoEnv>()

	hono.post(
		'/escrever',
		criarRateLimit({
			limite: 2,
			janelaMs: 60_000,
			proxiesConfiaveis: 1,
			maxChaves: 1000,
			enderecoDaConexao: c => c.req.header('x-socket-de-teste') ?? null,
			log: () => {},
			...opcoes,
		}),
		c => c.json({ ok: true }),
	)

	return hono
}

interface Chamada {
	/** O `x-forwarded-for` como ele chega: o que o cliente mandou mais o que o proxy anexou. */
	encaminhado?: string
	socket?: string
}

async function chamar(hono: Hono<HonoEnv>, { encaminhado, socket }: Chamada = {}) {
	const headers: Record<string, string> = {}
	if (encaminhado) headers['x-forwarded-for'] = encaminhado
	if (socket) headers['x-socket-de-teste'] = socket

	const res = await hono.request('/escrever', { method: 'POST', headers })

	return { status: res.status, retryAfter: res.headers.get('retry-after') }
}

describe('rate limit da rota pública de escrita', () => {
	it('deixa passar até o limite e recusa a próxima', async () => {
		const hono = app({ limite: 2 })

		expect((await chamar(hono, { socket: '203.0.113.5' })).status).toBe(200)
		expect((await chamar(hono, { socket: '203.0.113.5' })).status).toBe(200)
		expect((await chamar(hono, { socket: '203.0.113.5' })).status).toBe(429)
	})

	it('diz no Retry-After quantos segundos faltam para a janela virar', async () => {
		const tempo = relogio()
		const hono = app({ limite: 1, janelaMs: 60_000, agora: tempo.agora })

		await chamar(hono, { socket: '203.0.113.5' })
		tempo.avancar(10_000)

		expect(await chamar(hono, { socket: '203.0.113.5' })).toEqual({ status: 429, retryAfter: '50' })
	})

	it('conta por chamador: um bloqueado não gasta o orçamento do outro', async () => {
		const hono = app({ limite: 1 })

		expect((await chamar(hono, { socket: '203.0.113.5' })).status).toBe(200)
		expect((await chamar(hono, { socket: '203.0.113.5' })).status).toBe(429)
		expect((await chamar(hono, { socket: '198.51.100.9' })).status).toBe(200)
	})

	it('devolve o orçamento quando a janela vence, e não um instante antes', async () => {
		const tempo = relogio()
		const hono = app({ limite: 1, janelaMs: 60_000, agora: tempo.agora })

		expect((await chamar(hono, { socket: '203.0.113.5' })).status).toBe(200)
		expect((await chamar(hono, { socket: '203.0.113.5' })).status).toBe(429)

		tempo.avancar(59_999)
		expect((await chamar(hono, { socket: '203.0.113.5' })).status).toBe(429)

		tempo.avancar(1)
		expect((await chamar(hono, { socket: '203.0.113.5' })).status).toBe(200)
	})

	/**
	 * O teste que justifica a leitura da direita para a esquerda. O atacante controla o começo
	 * do `x-forwarded-for` e troca a cada chamada; o que o nosso proxy anexou no fim é sempre o
	 * mesmo. Lendo o primeiro item, as três chamadas cairiam em baldes diferentes e o limite
	 * não limitaria nada.
	 */
	it('ignora o que o cliente prefixou no x-forwarded-for', async () => {
		const hono = app({ limite: 2, proxiesConfiaveis: 1 })

		expect((await chamar(hono, { encaminhado: '9.9.9.1, 203.0.113.5' })).status).toBe(200)
		expect((await chamar(hono, { encaminhado: '9.9.9.2, 203.0.113.5' })).status).toBe(200)
		expect((await chamar(hono, { encaminhado: '9.9.9.3, 203.0.113.5' })).status).toBe(429)
	})

	it('separa quem o proxy anexou como endereços diferentes', async () => {
		const hono = app({ limite: 1, proxiesConfiaveis: 1 })

		expect((await chamar(hono, { encaminhado: '203.0.113.5' })).status).toBe(200)
		expect((await chamar(hono, { encaminhado: '203.0.113.6' })).status).toBe(200)
		expect((await chamar(hono, { encaminhado: '203.0.113.5' })).status).toBe(429)
	})

	/**
	 * Lista curta demais para a topologia configurada: sobrou só o que o cliente escreveu.
	 * Cair para o endereço do socket é o que impede o atacante de ganhar um balde novo a cada
	 * chamada — se caísse para o item da esquerda, as duas chamadas passariam.
	 */
	it('cai para o endereço da conexão quando a lista é mais curta que os proxies confiáveis', async () => {
		const hono = app({ limite: 1, proxiesConfiaveis: 2 })

		expect((await chamar(hono, { encaminhado: '9.9.9.1', socket: '203.0.113.5' })).status).toBe(200)
		expect((await chamar(hono, { encaminhado: '9.9.9.2', socket: '203.0.113.5' })).status).toBe(429)
	})

	/**
	 * A topologia com dois proxies, lida certo — que é a configuração que o time vai rodar se
	 * o Render tiver mais de um salto na frente da API, e que nenhum teste cobria.
	 *
	 * `evil, <cliente>, <proxy1>`: o atacante escreveu `evil`, o proxy de fora anexou o
	 * endereço real dele, e o nosso anexou o do proxy de fora. Com `n = 2`, a chave é o item
	 * do meio. As três asserções fecham as três leituras erradas possíveis: a da esquerda
	 * (`evil`), a da direita (`proxy1`, que jogaria todo mundo num balde só) e a certa.
	 */
	it('com dois proxies confiáveis, conta o item do meio', async () => {
		const hono = app({ limite: 1, proxiesConfiaveis: 2 })

		expect((await chamar(hono, { encaminhado: 'evil-1, 203.0.113.5, 10.0.0.1' })).status).toBe(200)
		// Mesmo cliente, prefixo trocado: continua o mesmo balde.
		expect((await chamar(hono, { encaminhado: 'evil-2, 203.0.113.5, 10.0.0.1' })).status).toBe(429)
		// Outro cliente atrás do mesmo proxy: balde próprio, e não o do proxy.
		expect((await chamar(hono, { encaminhado: 'evil-1, 203.0.113.6, 10.0.0.1' })).status).toBe(200)
	})

	/**
	 * O contrário do teste acima, e a razão de o comentário do módulo ter sido reescrito:
	 * `n` maior que a topologia real **inverte** o limite, em vez de só afrouxá-lo. Aqui a
	 * topologia real é 1 proxy e a configuração diz 2.
	 *
	 * Este teste existe para o dia em que alguém "consertar" o fallback do `indice < 0` para
	 * cair no item da esquerda: as duas metades mudariam juntas e o texto do módulo ficaria
	 * mentindo de novo.
	 */
	it('com n maior que a topologia real, solta quem manda xff e junta quem não manda', async () => {
		const hono = app({ limite: 2, proxiesConfiaveis: 2, enderecoDaConexao: () => '10.0.0.1' })

		// Manda o próprio xff: o proxy real anexa um item só, e a leitura cai no texto dele.
		for (const prefixo of ['evil-1', 'evil-2', 'evil-3', 'evil-4']) {
			expect((await chamar(hono, { encaminhado: `${prefixo}, 198.51.100.66` })).status).toBe(200)
		}

		// Não manda: lista de um item, `indice < 0`, e todos caem no socket do proxy.
		expect((await chamar(hono, { encaminhado: '203.0.113.1' })).status).toBe(200)
		expect((await chamar(hono, { encaminhado: '203.0.113.2' })).status).toBe(200)
		expect((await chamar(hono, { encaminhado: '203.0.113.3' })).status).toBe(429)
	})

	it('ignora o x-forwarded-for inteiro quando não há proxy nosso na frente', async () => {
		const hono = app({ limite: 1, proxiesConfiaveis: 0 })

		expect((await chamar(hono, { encaminhado: '9.9.9.1', socket: '203.0.113.5' })).status).toBe(200)
		expect((await chamar(hono, { encaminhado: '9.9.9.2', socket: '203.0.113.5' })).status).toBe(429)
	})

	/**
	 * Sem endereço nenhum não dá para separar chamador, e passar livre desligaria o controle
	 * calado. O balde único faz o deploy mal configurado aparecer como 429 cedo demais, que é
	 * ruidoso de propósito.
	 */
	it('joga no mesmo balde quem não deu para identificar, em vez de deixar passar', async () => {
		const hono = app({ limite: 1 })

		expect((await chamar(hono)).status).toBe(200)
		expect((await chamar(hono)).status).toBe(429)
	})
})

/**
 * `proxiesConfiaveis` errado é a falha silenciosa deste middleware: o sintoma é 429 cedo
 * demais para alguns, que é igualzinho a um limite apertado, enquanto o atacante passa. As
 * duas linhas de log são o que torna isso conferível sem ninguém precisar lembrar.
 */
describe('log de diagnóstico do rate limit', () => {
	function coletor() {
		const linhas: Array<{ mensagem: string; dados: Record<string, unknown> }> = []
		return {
			linhas,
			log: (mensagem: string, dados: Record<string, unknown>) => linhas.push({ mensagem, dados }),
		}
	}

	it('anuncia a configuração resolvida ao ser construído', () => {
		const { linhas, log } = coletor()

		criarRateLimit({ limite: 3, janelaMs: 30_000, proxiesConfiaveis: 2, maxChaves: 50, log })

		expect(linhas).toHaveLength(1)
		expect(linhas[0]?.dados).toEqual({
			limite: 3,
			janelaSegundos: 30,
			proxiesConfiaveis: 2,
			maxChaves: 50,
		})
	})

	it('registra o primeiro x-forwarded-for recebido, com a chave que ele virou', async () => {
		const { linhas, log } = coletor()
		const hono = app({ proxiesConfiaveis: 1, log })

		await chamar(hono, { encaminhado: 'evil-1, 203.0.113.5' })

		expect(linhas[1]?.dados).toEqual({
			xForwardedFor: 'evil-1, 203.0.113.5',
			chave: '203.0.113.5',
			proxiesConfiaveis: 1,
		})
	})

	it('não repete o log a cada requisição', async () => {
		const { linhas, log } = coletor()
		const hono = app({ log })

		await chamar(hono, { encaminhado: '203.0.113.5' })
		await chamar(hono, { encaminhado: '203.0.113.6' })
		await chamar(hono, { encaminhado: '203.0.113.7' })

		expect(linhas).toHaveLength(2)
	})
})

/**
 * O teto de memória é a parte que status HTTP não prova: um mapa limpo e um mapa vazando
 * respondem igual. Por isso o contador é medido direto.
 */
describe('contador de janelas', () => {
	const JANELA = 60_000

	it('não guarda mais chaves que o teto, por mais chamadores que apareçam', () => {
		const contador = new ContadorDeJanelas(JANELA, 10)

		for (let i = 0; i < 500; i++) {
			contador.registrar(`ip-${i}`, 1_000)
		}

		expect(contador.tamanho).toBeLessThanOrEqual(10)
	})

	it('joga fora as janelas vencidas antes de descartar quem ainda está vivo', () => {
		const contador = new ContadorDeJanelas(JANELA, 4)

		for (const ip of ['a', 'b', 'c', 'd']) {
			contador.registrar(ip, 1_000)
		}
		expect(contador.tamanho).toBe(4)

		// Todas venceram; a próxima requisição varre o mapa e sobra só ela.
		contador.registrar('e', 1_000 + JANELA)

		expect(contador.tamanho).toBe(1)
	})

	it('descarta primeiro a janela mais antiga quando todas estão vivas', () => {
		const contador = new ContadorDeJanelas(JANELA, 4)

		for (const ip of ['a', 'b', 'c', 'd']) {
			contador.registrar(ip, 1_000)
		}

		// Mapa cheio de janela viva: entra 'e', sai a mais antiga.
		contador.registrar('e', 1_000)

		expect(contador.registrar('d', 1_000).contagem).toBe(2)
		expect(contador.registrar('a', 1_000).contagem).toBe(1)
	})

	it('conta na mesma janela sem esticar o vencimento', () => {
		const contador = new ContadorDeJanelas(JANELA, 10)

		const primeira = contador.registrar('a', 1_000)
		const segunda = contador.registrar('a', 30_000)

		expect(primeira.expiraEm).toBe(1_000 + JANELA)
		expect(segunda.expiraEm).toBe(1_000 + JANELA)
		expect(segunda.contagem).toBe(2)
	})
})
