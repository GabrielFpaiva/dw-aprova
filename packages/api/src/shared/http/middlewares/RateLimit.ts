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
 * E, com `RATE_LIMIT_PROXIES_CONFIAVEIS` maior que a topologia real, ele **se inverte**:
 * solta quem manda o próprio `x-forwarded-for` e junta os usuários legítimos num balde só.
 * A reprodução está em `enderecoEncaminhado`, e é o motivo de a configuração resolvida ir
 * para o log no boot.
 *
 * Não cobre, também, o caminho de autenticação: este middleware é da rota, e roda depois dos
 * dois `app.use('*')` globais (`authentication` e `identidadeDeCliente`). Verificar assinatura
 * de token não passa por aqui e não tem limite próprio — fica anotado, e não é desta rodada.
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

	/** Desfaz uma contagem da janela vigente da chave (a reserva que não se usou). Sem janela vigente, nada. */
	devolver(chave: string, momento: number): void {
		const janela = this.janelas.get(chave)
		if (janela && janela.expiraEm > momento && janela.contagem > 0) janela.contagem -= 1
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
	/** Trocável no teste, para o log de boot não sujar a saída. Default: `console.info`. */
	log?: (mensagem: string, dados: Record<string, unknown>) => void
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
 * Lista curta demais para o `n` configurado devolve `null`, e o chamador cai para o endereço
 * do socket. Nunca para o item da esquerda.
 *
 * ## `n` maior que a topologia real não desliga o limite: ele o inverte
 *
 * Já escrevemos aqui que errar `n` para cima "faz o limite virar enfeite". **Estava errado, e
 * errado na direção que importa.** Os dois ramos desta função disparam ao mesmo tempo, em
 * populações opostas. Reprodução com topologia real de 1 proxy, `n = 2` e limite 2:
 *
 * ```
 * ATACANTE (manda x-forwarded-for próprio, rotaciona o prefixo):
 *   req 1..5 → 200 200 200 200 200      (nenhum limite)
 * USUÁRIOS LEGÍTIMOS DISTINTOS (não mandam xff; o proxy anexa o IP real de cada um):
 *   usuário 1..5 → 200 200 429 429 429  (cinco IPs distintos num balde só)
 * ```
 *
 * Quem **manda** o próprio `x-forwarded-for` alonga a lista o bastante para `length - n`
 * cair no texto dele, e ganha um balde novo a cada chamada. Quem **não manda** deixa a lista
 * curta, cai no `indice < 0`, e vai para o endereço do socket — que atrás de um proxy é o
 * endereço único do proxy, igual para todo mundo. O atacante fica livre e os usuários de
 * verdade se atropelam num balde só.
 *
 * Errar `n` para baixo é o oposto: lê-se o endereço fixo de um proxy, todo mundo cai no mesmo
 * balde e o limite aperta demais — barulhento, mas sem soltar ninguém.
 *
 * Por isso o default é 1, o `.env.example` de desenvolvimento traz 0, e a configuração
 * resolvida é registrada no log no boot: ver `criarRateLimit`.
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
	const log = opcoes.log ?? ((mensagem, dados) => console.info(mensagem, dados))

	const contador = new ContadorDeJanelas(janelaMs, maxChaves)

	/**
	 * O `proxiesConfiaveis` é o parâmetro cujo erro é silencioso: errado para cima, o sintoma
	 * é "alguns usuários tomam 429 cedo", que é indistinguível de um limite apenas apertado,
	 * enquanto o atacante passa livre. Anunciar a configuração resolvida no boot, e o primeiro
	 * `x-forwarded-for` que de fato chegou, transforma "alguém precisa conferir a topologia"
	 * numa conta que duas linhas de log fecham: quantos itens a lista tem, e qual deles virou
	 * chave.
	 */
	log('rate limit configurado', {
		limite,
		janelaSegundos: janelaMs / 1000,
		proxiesConfiaveis,
		maxChaves,
	})

	let primeira = true

	return createMiddleware<HonoEnv>(async (c, next) => {
		const momento = agora()
		const chave = chaveDoChamador(c, proxiesConfiaveis, enderecoDaConexao)

		if (primeira) {
			primeira = false
			log('rate limit: primeiro x-forwarded-for recebido', {
				xForwardedFor: c.req.header('x-forwarded-for') ?? null,
				chave,
				proxiesConfiaveis,
			})
		}

		const janela = contador.registrar(chave, momento)

		if (janela.contagem > limite) {
			const segundos = Math.max(1, Math.ceil((janela.expiraEm - momento) / 1000))
			c.header('Retry-After', String(segundos))
			return c.json({ error: 'MUITAS_REQUISICOES' }, 429)
		}

		return next()
	})
}
