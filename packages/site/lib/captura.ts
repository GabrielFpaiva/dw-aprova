import { conversaNoWhatsapp, WHATSAPP } from './conteudo'

/**
 * A página de captura (task 61, decisão 3 da supertask de 29/09): o destino de todo anúncio, bio e link
 * de corretor. Lê a UTM do endereço, pede nome e WhatsApp, grava o lead (`POST /leads/captura`, task 60)
 * e manda a pessoa ao `wa.me` da DW com a mensagem pronta.
 *
 * Tudo aqui é puro e testado em `captura.test.ts`, que também cruza as regras com as da API.
 */

/** Onde a página mora. É o link que vai no anúncio: `/contato?utm_source=instagram&utm_campaign=…`. */
export const ROTA_DA_CAPTURA = '/contato'

/**
 * A página só existe com `CAPTURA_LIGADA=true` (servidor). Desligada por padrão: o lead da captura ainda
 * não é alcançado pelos pedidos do titular (LGPD, spec da task 60, "Fica de fora"), o número do WhatsApp
 * é o de demonstração (`WHATSAPP`, pendência 8) e a política de privacidade não existe (pendência 9).
 * Ver a spec da task 61.
 */
export function capturaLigada(valor: string | undefined = process.env.CAPTURA_LIGADA): boolean {
	return valor === 'true'
}

/** O enum `OrigemDoLead` da API (`lead/enums/OrigemDoLead.ts`); o teste confere que é a mesma lista. */
export const ORIGENS_DA_API = [
	'INDICACAO',
	'PLANTAO_LOJA',
	'INSTAGRAM',
	'FACEBOOK',
	'WHATSAPP',
	'SITE',
	'OUTRO',
] as const

export type OrigemDoLead = (typeof ORIGENS_DA_API)[number]

/**
 * Os valores de `utm_source` que a página reconhece. Os curtos (`ig`, `fb`) são os que o Gerenciador de
 * Anúncios da Meta escreve com `{{site_source_name}}`. O que não estiver aqui vira `OUTRO`, e o valor cru
 * continua no `link`.
 */
const ORIGEM_DO_UTM: Record<string, OrigemDoLead> = {
	instagram: 'INSTAGRAM',
	insta: 'INSTAGRAM',
	ig: 'INSTAGRAM',
	facebook: 'FACEBOOK',
	fb: 'FACEBOOK',
	whatsapp: 'WHATSAPP',
	wa: 'WHATSAPP',
	wpp: 'WHATSAPP',
	zap: 'WHATSAPP',
	indicacao: 'INDICACAO',
	plantao: 'PLANTAO_LOJA',
	loja: 'PLANTAO_LOJA',
	site: 'SITE',
}

/**
 * O canal do lead a partir do `utm_source`. Sem `utm_source`, a pessoa chegou à página sem campanha
 * marcada: o que se sabe é que veio pelo site (`SITE`). Com um valor que a lista não conhece, `OUTRO`.
 */
export function origemDoUtm(fonte: string | null | undefined): OrigemDoLead {
	const chave = (fonte ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase()
	if (!chave) return 'SITE'
	return ORIGEM_DO_UTM[chave] ?? 'OUTRO'
}

/** Os limites do `CapturarLeadInputSchema` da API: a página não manda o que ela recusa. */
export const NOME_MAXIMO = 120
export const UTM_MAXIMA = 120
export const LINK_MAXIMO = 2000
export const CORRETOR_MAXIMO = 16

/** Os parâmetros que sobram no link quando a URL inteira passa do limite. */
const PARAMETROS_DA_ORIGEM = [
	'utm_source',
	'utm_medium',
	'utm_campaign',
	'utm_content',
	'utm_term',
	'corretor',
]

export interface OrigemDaCaptura {
	origem: OrigemDoLead
	campanha?: string
	anuncio?: string
	link?: string
	corretor?: string
}

/** Texto da UTM aparado; em branco é ausência, e acima do limite é cortado (a API recusaria o lead inteiro). */
function textoDaUtm(valor: string | null): string | undefined {
	const limpo = valor?.trim()
	return limpo ? limpo.slice(0, UTM_MAXIMA) : undefined
}

/**
 * A URL por onde a pessoa chegou, com a UTM. Só `http(s)`, como a API. Passando de 2000 caracteres (um
 * `fbclid` enorme, parâmetros de outro rastreador), fica só o caminho com a UTM e o corretor: a origem
 * não se perde e a API não recusa o lead.
 */
function linkDaCaptura(url: URL): string | undefined {
	if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined
	if (url.href.length <= LINK_MAXIMO) return url.href
	const curto = new URL(url.origin + url.pathname)
	for (const nome of PARAMETROS_DA_ORIGEM) {
		const valor = url.searchParams.get(nome)
		if (valor !== null) curto.searchParams.set(nome, valor)
	}
	return curto.href.length <= LINK_MAXIMO ? curto.href : undefined
}

/**
 * O que a página manda de onde a pessoa veio, lido do endereço dela: `utm_source` vira a origem,
 * `utm_campaign` a campanha, `utm_content` o anúncio, `corretor` o código do corretor, e a URL inteira o
 * link. Código de corretor maior do que qualquer código existente não vai (a API recusaria o lead).
 */
export function origemDaCaptura(endereco: string): OrigemDaCaptura {
	const url = new URL(endereco)
	const busca = url.searchParams
	const corretor = busca.get('corretor')?.trim()
	return {
		origem: origemDoUtm(busca.get('utm_source')),
		campanha: textoDaUtm(busca.get('utm_campaign')),
		anuncio: textoDaUtm(busca.get('utm_content')),
		link: linkDaCaptura(url),
		corretor: corretor && corretor.length <= CORRETOR_MAXIMO ? corretor : undefined,
	}
}

export function somenteDigitos(valor: string): string {
	return valor.replace(/\D/g, '')
}

/**
 * A regra do `semDdi` da API (`shared/objects/Telefone.ts`): o 55 sai só da frente de 12 ou 13 dígitos.
 * Com 10 ou 11, o 55 é o DDD do Rio Grande do Sul.
 */
export function semDdi(valor: string): string {
	const digitos = somenteDigitos(valor)
	return (digitos.length === 12 || digitos.length === 13) && digitos.startsWith('55')
		? digitos.slice(2)
		: digitos
}

/**
 * "(83) 9 9876-5432" enquanto se digita; o WhatsApp colado com o +55 já aparece sem ele. O que passa de
 * 11 dígitos sem o DDI fica em dígitos crus, para a pessoa ver o que sobrou (a validação recusa): a
 * máscara não corta, senão "+55 83 99876-54321" perdia o último dígito calada e passava por válido.
 */
export function mascararWhatsApp(valor: string): string {
	const d = semDdi(valor)
	if (d.length > 11) return d
	if (d.length <= 2) return d ? `(${d}` : ''
	const ddd = `(${d.slice(0, 2)}) `
	const resto = d.slice(2)
	if (d.length === 11) return `${ddd}${resto[0]} ${resto.slice(1, 5)}-${resto.slice(5)}`
	return resto.length > 4 ? `${ddd}${resto.slice(0, 4)}-${resto.slice(4)}` : `${ddd}${resto}`
}

export interface ValoresDaCaptura {
	nome: string
	whatsapp: string
}

export type CampoDaCaptura = keyof ValoresDaCaptura

export function erroDoNome(nome: string): string | undefined {
	const limpo = nome.trim()
	if (limpo.length < 2) return 'Informe seu nome.'
	if (limpo.length > NOME_MAXIMO) return `Use até ${NOME_MAXIMO} caracteres no nome.`
	return undefined
}

/** A mesma régua do `TelefoneComDdiSchema` da API: 10 ou 11 dígitos com DDD, depois de tirar o +55. */
export function erroDoWhatsApp(valor: string): string | undefined {
	const d = semDdi(valor)
	if (d.length === 0) return 'Informe seu WhatsApp com DDD.'
	if (d.length < 10) return 'Número incompleto. Confira o DDD e os dígitos.'
	if (d.length > 11) return 'Número com dígitos a mais. Confira o WhatsApp.'
	return undefined
}

export function validarCaptura(v: ValoresDaCaptura): Partial<Record<CampoDaCaptura, string>> {
	const erros: Partial<Record<CampoDaCaptura, string>> = {}
	const nome = erroDoNome(v.nome)
	const whatsapp = erroDoWhatsApp(v.whatsapp)
	if (nome) erros.nome = nome
	if (whatsapp) erros.whatsapp = whatsapp
	return erros
}

/** O corpo do `POST /leads/captura`, sem máscara e sem o que veio em branco. */
export function corpoDaCaptura(v: ValoresDaCaptura, origem: OrigemDaCaptura, campanhaPadrao?: string) {
	const corpo: Record<string, string> = { nome: v.nome.trim(), telefone: semDdi(v.whatsapp) }
	// a `utm_campaign` da URL vence a campanha da página
	origem = { ...origem, campanha: origem.campanha ?? campanhaPadrao }
	for (const [chave, valor] of Object.entries(origem)) if (valor) corpo[chave] = valor
	return corpo
}

/**
 * A mensagem que abre a conversa. Sem nome nem telefone: o `wa.me` com a mensagem fica no histórico do
 * navegador e passa pela Meta, e a DW já tem os dois no lead. O WhatsApp de quem escreve identifica a
 * conversa.
 */
export const MENSAGEM_DA_CAPTURA =
	'Olá! Deixei meu contato no site da DW e quero saber mais sobre os apartamentos.'

/** O `wa.me` da DW (`WHATSAPP`, o mesmo da barra) com a mensagem pronta. */
export const CONVERSA_DA_CAPTURA = conversaNoWhatsapp(WHATSAPP, MENSAGEM_DA_CAPTURA)

/**
 * A saída de quem não quer deixar o contato, ou de quando a gravação falhou: a conversa sem o lead.
 * A mensagem não diz "deixei meu contato", porque aí ele não ficou.
 */
export const CONVERSA_DIRETA = conversaNoWhatsapp(
	WHATSAPP,
	'Olá! Vim pelo site da DW e quero saber mais sobre os apartamentos.',
)

export type ResultadoDaCaptura = 'recebido' | 'limite' | 'recusado' | 'falha' | 'rede'

/** Quanto a página espera a API antes de dizer que não conseguiu. */
export const ESPERA_DA_CAPTURA_MS = 15_000

/**
 * Manda o lead. Nunca lança: o formulário mostra uma mensagem por resultado.
 *
 * - `recebido`: 201 (a API responde igual para o WhatsApp que já estava na fila).
 * - `limite`: 429 do limite por origem (`criarRateLimit`).
 * - `recusado`: 400, o que a validação daqui deixou passar.
 * - `rede`: sem resposta (sem internet, a API fora do ar, tempo esgotado).
 * - `falha`: qualquer outra resposta, ou a página sem `NEXT_PUBLIC_API_URL`.
 */
export async function enviarCaptura(
	corpo: Record<string, string>,
	{
		api = process.env.NEXT_PUBLIC_API_URL,
		buscar = globalThis.fetch,
		esperaMs = ESPERA_DA_CAPTURA_MS,
	}: { api?: string; buscar?: typeof fetch; esperaMs?: number } = {},
): Promise<ResultadoDaCaptura> {
	if (!api) return 'falha'
	let resposta: Response
	try {
		resposta = await buscar(`${api}/leads/captura`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(corpo),
			signal: AbortSignal.timeout(esperaMs),
		})
	} catch {
		return 'rede'
	}
	if (resposta.status === 201) {
		try {
			return (await resposta.json())?.recebido === true ? 'recebido' : 'falha'
		} catch {
			return 'falha'
		}
	}
	if (resposta.status === 429) return 'limite'
	if (resposta.status === 400) return 'recusado'
	return 'falha'
}

/** O texto de cada resultado que não foi o recebido. */
export const MENSAGEM_DO_RESULTADO: Record<Exclude<ResultadoDaCaptura, 'recebido'>, string> = {
	limite:
		'Recebemos muitas tentativas daqui. Espere um minuto e tente de novo, ou fale direto pelo WhatsApp.',
	recusado: 'Não conseguimos registrar esses dados. Confira seu nome e WhatsApp e tente de novo.',
	falha:
		'Não conseguimos registrar seu contato agora. Tente de novo em instantes, ou fale direto pelo WhatsApp.',
	rede: 'Sem conexão com a DW agora. Confira sua internet e tente de novo, ou fale direto pelo WhatsApp.',
}

/** Os textos da página. Sem promessa de aprovação: quem responde é o corretor, no WhatsApp. */
export const TEXTOS_DA_CAPTURA = {
	kicker: 'Minha Casa Minha Vida em João Pessoa',
	titulo: 'Fale com um corretor da DW',
	apoio: 'Deixe seu nome e WhatsApp. Em seguida abrimos a conversa com a DW para você tirar suas dúvidas.',
	acao: 'Continuar no WhatsApp',
	enviando: 'Enviando…',
	aviso: 'Usamos seu nome e WhatsApp só para a DW falar com você sobre o seu imóvel.',
	recebido: 'Recebemos seu contato. Abrindo o WhatsApp da DW…',
	abrirDeNovo: 'Abrir o WhatsApp',
	direto: 'Prefere não deixar o contato? Fale direto pelo WhatsApp',
} as const

/** Quem embute o formulário sem abrir o WhatsApp (`semConversa`) não pode prometê-lo no botão. */
export const TEXTOS_SEM_CONVERSA = { acao: 'Liberar meu acesso', recebido: 'Recebemos seu contato.' } as const

/** Depois do 201 a captura segue para o WhatsApp, salvo quem a embute e mostra outro desfecho. */
export function seguirParaConversa(semConversa?: boolean): boolean {
	return !semConversa
}
