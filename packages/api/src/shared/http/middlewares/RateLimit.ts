import type { Context } from 'hono'
import { getConnInfo } from 'hono/bun'
import { createMiddleware } from 'hono/factory'
import type { HonoEnv } from '../HonoEnv'

/**
 * Limite de requisições por chamador, em memória, para rota pública de escrita.
 *
 * ## O que isto defende, e o que não defende
 *
 * Defende contra **uma origem só** martelando a rota: script ingênuo, cliente com retry
 * quebrado, curioso gerando CPF válido em laço. É o caso real de hoje, e é barato de fechar.
 *
 * **Não** defende contra atacante distribuído. Quem tem botnet, pool de proxies residenciais
 * ou um `/64` de IPv6 troca de endereço a cada chamada e passa por baixo disto sem esforço.
 * Limite por IP é atrito, não autenticação — o que fecha de verdade a criação de linha
 * durável por anônimo é prova de posse antes de a linha existir (código por SMS ou e-mail),
 * que é requisito do onboarding do app do cliente, não desta camada.
 *
 * Também não defende nada se o `RATE_LIMIT_PROXIES_CONFIAVEIS` estiver errado para cima —
 * ver a nota em `enderecoEncaminhado`.
 *
 * ## Estado em memória, e o que isso custa
 *
 * O contador vive no processo. Duas instâncias da API são **dois orçamentos independentes**,
 * e reinício zera todo mundo: o limite efetivo é `limite × instâncias`. É aceitável no
 * tamanho de hoje (uma instância no Render) e só some com um contador compartilhado —
 * deliberadamente não trouxemos Redis para isto agora.
 */

const LIMITE_PADRAO = 10
const JANELA_PADRAO_SEGUNDOS = 60
const PROXIES_CONFIAVEIS_PADRAO = 1
const MAX_CHAVES_PADRAO = 10_000

/** Balde único de quem não deu para identificar. Ver `chaveDoChamador`. */
const CHAVE_DESCONHECIDA = 'desconhecido'

export interface Janela {
	contagem: number
	expiraEm: number
}

/**
 * As janelas abertas, com teto de chaves.
 *
 * Separado do middleware porque o teto é a parte que precisa ser **medida**, e não inferida
 * de status HTTP: um `Map<ip, timestamps[]>` que cresce para sempre vira o próprio negador
 * de serviço, e o comportamento externo de um mapa limpo e de um mapa vazando é idêntico.
 *
 * A janela é fixa: um contador e um vencimento por chave, em vez da lista de instantes de
 * cada requisição. Assim a entrada tem tamanho constante e quem mais bate é quem menos
 * ocupa memória — o contrário do que acontece guardando timestamps.
 */
export class ContadorDeJanelas {
	private readonly janelas = new Map<string, Janela>()
	private readonly janelaMs: number
	private readonly maxChaves: number
	/** Abaixo disto a limpeza para, para não varrer o mapa inteiro a cada requisição. */
	private readonly alvoDeChaves: number

	constructor(janelaMs: number, maxChaves: number) {
		this.janelaMs = janelaMs
		this.maxChaves = maxChaves
		this.alvoDeChaves = Math.max(1, Math.floor(maxChaves * 0.9))
	}

	/** Quantas janelas estão guardadas agora. É o que o teste do teto observa. */
	get tamanho(): number {
		return this.janelas.size
	}

	/** Conta mais uma requisição da chave e devolve a janela dela depois da contagem. */
	registrar(chave: string, momento: number): Janela {
		if (this.janelas.size >= this.maxChaves) this.limpar(momento)

		const janela = this.janelas.get(chave)
		if (janela && janela.expiraEm > momento) {
			janela.contagem += 1
			return janela
		}

		// Reinsere para o mapa ficar ordenado por início de janela, que é o critério da
		// limpeza. `set` numa chave que já existe não muda a posição dela.
		this.janelas.delete(chave)
		const nova: Janela = { contagem: 1, expiraEm: momento + this.janelaMs }
		this.janelas.set(chave, nova)

		return nova
	}

	/**
	 * Sem `setInterval`: um timer segurando o processo vivo é pior que o problema, e varrer
	 * sob demanda é O(n) amortizado sobre as inserções que encheram o mapa.
	 */
	private limpar(momento: number) {
		for (const [chave, janela] of this.janelas) {
			if (janela.expiraEm <= momento) this.janelas.delete(chave)
		}

		// Cheio de janela viva: descarta as mais antigas, para o mapa não crescer sem teto.
		// Quem for descartado ganha orçamento novo — o limite degrada para não limitar, e não
		// para consumir memória sem fim. É a troca escolhida, e ela só é alcançável por
		// atacante distribuído, que já passava por baixo deste controle de qualquer jeito.
		for (const chave of this.janelas.keys()) {
			if (this.janelas.size <= this.alvoDeChaves) break
			this.janelas.delete(chave)
		}
	}
}

export interface RateLimitOptions {
	/** Quantas requisições cabem na janela. Default: `RATE_LIMIT_MAX_REQUISICOES` ou 10. */
	limite?: number
	/** Tamanho da janela. Default: `RATE_LIMIT_JANELA_SEGUNDOS` ou 60s. */
	janelaMs?: number
	/** Quantos proxies nossos ficam na frente da API. Default: `RATE_LIMIT_PROXIES_CONFIAVEIS` ou 1. */
	proxiesConfiaveis?: number
	/** Teto de chaves vivas no mapa. Default: `RATE_LIMIT_MAX_CHAVES` ou 10000. */
	maxChaves?: number
	/** Trocável no teste, para provar que a janela vira sem dormir esperando. */
	agora?: () => number
	/** Trocável no teste, e é o que sobra quando não há `x-forwarded-for` confiável. */
	enderecoDaConexao?: (c: Context) => string | null
}

function numeroDoAmbiente(nome: string, padrao: number, minimo: number): number {
	const bruto = Number(process.env[nome])
	return Number.isFinite(bruto) && bruto >= minimo ? Math.floor(bruto) : padrao
}

/**
 * Lê o endereço do cliente no `x-forwarded-for` contando **da direita para a esquerda**.
 *
 * O header é escrito pelo cliente e só depois completado pelos proxies: cada um anexa no fim
 * o endereço de quem falou com ele. Então o pedaço da esquerda é o que o atacante mandou, e
 * o da direita é o que a nossa borda observou. Pegar o primeiro item — que é o que quase
 * toda implementação ingênua faz — é dar ao atacante o direito de escolher o próprio balde e
 * rodar um endereço novo a cada chamada: o limite existiria e não limitaria nada.
 *
 * Com `n` proxies nossos na frente, o cliente é `lista[lista.length - n]`.
 *
 * **A configuração erra para um lado só.** `n` maior que a topologia real faz a gente ler um
 * item que o atacante escreveu, e aí o limite vira enfeite. `n` menor faz a gente ler o
 * endereço fixo de um proxy, jogar todo mundo no mesmo balde e limitar demais — barulhento,
 * mas seguro. Por isso o default é 1 e quem faz o deploy tem que conferir a topologia.
 *
 * Lista curta demais para o `n` configurado devolve `null`, e o chamador cai para o endereço
 * do socket. Nunca para o item da esquerda.
 */
function enderecoEncaminhado(header: string | undefined, proxiesConfiaveis: number): string | null {
	if (!header || proxiesConfiaveis < 1) return null

	const lista = header
		.split(',')
		.map(parte => parte.trim())
		.filter(Boolean)

	const indice = lista.length - proxiesConfiaveis
	if (indice < 0) return null

	return lista[indice]?.toLowerCase() ?? null
}

function enderecoDoSocket(c: Context): string | null {
	try {
		return getConnInfo(c).remote.address ?? null
	} catch {
		// Sem servidor Bun no contexto — `app.request()` de teste, por exemplo.
		return null
	}
}

/**
 * De quem é a requisição, para efeito de contagem.
 *
 * Quando não dá para identificar ninguém, todo mundo cai no mesmo balde em vez de passar
 * livre. Isso é de propósito: identificar é o que sustenta o controle, e falhar aberto
 * desligaria o limite calado. O preço é que, nesse estado — que só acontece com deploy mal
 * configurado —, usuários legítimos dividem um orçamento e o 429 aparece cedo. É para doer e
 * ser notado.
 */
function chaveDoChamador(
	c: Context,
	proxiesConfiaveis: number,
	enderecoDaConexao: (c: Context) => string | null,
): string {
	const encaminhado = enderecoEncaminhado(c.req.header('x-forwarded-for'), proxiesConfiaveis)
	if (encaminhado) return encaminhado

	const conexao = enderecoDaConexao(c)
	if (conexao) return conexao.toLowerCase()

	return CHAVE_DESCONHECIDA
}

/**
 * Cada chamada devolve um limitador com o **seu próprio** contador: uma rota não gasta o
 * orçamento de outra.
 */
export function criarRateLimit(opcoes: RateLimitOptions = {}) {
	const limite = opcoes.limite ?? numeroDoAmbiente('RATE_LIMIT_MAX_REQUISICOES', LIMITE_PADRAO, 1)
	const janelaMs =
		opcoes.janelaMs ?? numeroDoAmbiente('RATE_LIMIT_JANELA_SEGUNDOS', JANELA_PADRAO_SEGUNDOS, 1) * 1000
	const proxiesConfiaveis =
		opcoes.proxiesConfiaveis ??
		numeroDoAmbiente('RATE_LIMIT_PROXIES_CONFIAVEIS', PROXIES_CONFIAVEIS_PADRAO, 0)
	const maxChaves = opcoes.maxChaves ?? numeroDoAmbiente('RATE_LIMIT_MAX_CHAVES', MAX_CHAVES_PADRAO, 1)
	const agora = opcoes.agora ?? Date.now
	const enderecoDaConexao = opcoes.enderecoDaConexao ?? enderecoDoSocket

	const contador = new ContadorDeJanelas(janelaMs, maxChaves)

	return createMiddleware<HonoEnv>(async (c, next) => {
		const momento = agora()
		const chave = chaveDoChamador(c, proxiesConfiaveis, enderecoDaConexao)
		const janela = contador.registrar(chave, momento)

		if (janela.contagem > limite) {
			const segundos = Math.max(1, Math.ceil((janela.expiraEm - momento) / 1000))
			c.header('Retry-After', String(segundos))
			return c.json({ error: 'MUITAS_REQUISICOES' }, 429)
		}

		return next()
	})
}
