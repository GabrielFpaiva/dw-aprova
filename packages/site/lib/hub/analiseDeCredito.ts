import type { TomSelo } from '@/components/hub/Selo'
import { baixarArquivo, chamarApi, ErroDaApi } from './api'
import { mensagemDaAcao } from './falhas'
import { diaMes } from './formatar'

/**
 * A análise de crédito como etapa do processo (task 65, decisão 7 da supertask de 29/09): entre os
 * documentos e a simulação, registrada pelo Gerente ou pelo correspondente. Aprovado segue para a
 * simulação; recusado e condicionado encerram o processo.
 *
 * O tamanho da condição é o da entidade `ProcessoCaixa` da API (`CONDICAO_DO_CREDITO`), e um teste lê
 * o arquivo dela: a tela que aceitasse mais mandaria o que já se sabe que vai falhar.
 */
export const CONDICAO_DO_CREDITO = { minimo: 2, maximo: 500 } as const

/**
 * O que o correspondente anexa à análise (task 96, reunião de 08/10), em qualquer resultado e opcional:
 * a descrição, até este tamanho, e o print, num destes tipos. Os dois são os da entidade
 * `ProcessoCaixa` da API (`DESCRICAO_DA_ANALISE` e `TIPOS_DO_PRINT`), e um teste lê o arquivo dela.
 */
export const DESCRICAO_DA_ANALISE = { maximo: 1000 } as const
export const TIPOS_DO_PRINT = ['image/png', 'image/jpeg', 'application/pdf'] as const

const BYTES_POR_MB = 1024 * 1024

/** O `ResultadoAnaliseCredito` da API. `APROVADO_30`/`_25`: o percentual do imóvel que o banco financia. */
export type ResultadoDoCredito = 'APROVADO_30' | 'APROVADO_25' | 'RECUSADO' | 'CONDICIONADO'

/** O que as leituras da C02 e da B08/A06 trazem em `credito` (`CreditoLidoSchema`, na API). */
export interface CreditoLido {
	resultado: ResultadoDoCredito
	condicao: string | null
	em: Date
	/** O nome de quem registrou. */
	por: string
	/** A descrição do correspondente (task 96). Ausente com a API de antes da task. */
	descricao?: string | null
	/** A análise tem print para baixar (task 96). Ausente com a API de antes da task. */
	temPrint?: boolean
}

export const RESULTADO_DO_CREDITO: Record<ResultadoDoCredito, { rotulo: string; tom: TomSelo }> = {
	APROVADO_30: { rotulo: 'Aprovado · 30% do imóvel', tom: 'green' },
	APROVADO_25: { rotulo: 'Aprovado · 25% do imóvel', tom: 'green' },
	RECUSADO: { rotulo: 'Recusado', tom: 'danger' },
	CONDICIONADO: { rotulo: 'Condicionado', tom: 'warn' },
}

/** As opções do campo do diálogo, na ordem da ata. */
export const OPCOES_DO_CREDITO = (Object.keys(RESULTADO_DO_CREDITO) as ResultadoDoCredito[]).map(valor => ({
	valor,
	rotulo: RESULTADO_DO_CREDITO[valor].rotulo,
}))

export const aprova = (resultado: ResultadoDoCredito) =>
	resultado === 'APROVADO_30' || resultado === 'APROVADO_25'

/** Em pontos de código, como a API conta (o `[...texto].length` da entidade e o `char_length` do banco). */
export const caracteresDaCondicao = (texto: string): number => [...texto.trim()].length

/**
 * O erro de tamanho de um campo, só dele: a condição e a descrição mostram cada uma o seu (review da
 * #220). `null` dentro do limite.
 */
export function textoLongo(texto: string, maximo: number, onde = ''): string | null {
	const n = caracteresDaCondicao(texto)
	return n > maximo ? `Use até ${maximo} caracteres${onde} (tem ${n}).` : null
}

export const descricaoLonga = (descricao: string) =>
	textoLongo(descricao, DESCRICAO_DA_ANALISE.maximo, ' na descrição')

/**
 * Confere antes de chamar a API. A condição só existe no condicionado, aparada; nos outros resultados
 * ela não vai, nem se o campo tiver sobrado preenchido de uma escolha anterior. A descrição (task 96)
 * vai em qualquer resultado, aparada; só de espaços, não vai.
 */
export function conferirAnaliseDeCredito(
	resultado: ResultadoDoCredito | '',
	condicao: string,
	descricao = '',
): { corpo: { resultado: ResultadoDoCredito; condicao?: string; descricao?: string } } | { erro: string } {
	if (!resultado) return { erro: 'Escolha o resultado da análise.' }
	const longa = descricaoLonga(descricao)
	if (longa) return { erro: longa }
	const comDescricao = caracteresDaCondicao(descricao) > 0 ? { descricao: descricao.trim() } : {}
	if (resultado !== 'CONDICIONADO') return { corpo: { resultado, ...comDescricao } }
	const tamanho = caracteresDaCondicao(condicao)
	if (tamanho < CONDICAO_DO_CREDITO.minimo) return { erro: 'Escreva a condição do crédito.' }
	const condicaoLonga = textoLongo(condicao, CONDICAO_DO_CREDITO.maximo)
	if (condicaoLonga) return { erro: condicaoLonga }
	return { corpo: { resultado, condicao: condicao.trim(), ...comDescricao } }
}

/**
 * O que o print escolhido tem de errado antes de subir, com o código que a API daria: não é imagem nem
 * PDF, está vazio, ou passa do limite da G05. O texto vem do mesmo mapa dos erros da API.
 */
export function problemaDoPrint(
	arquivo: File,
	limiteMb: number,
): 'PRINT_INVALIDO' | 'ARQUIVO_ACIMA_DO_LIMITE' | null {
	if (!(TIPOS_DO_PRINT as readonly string[]).includes(arquivo.type) || arquivo.size <= 0)
		return 'PRINT_INVALIDO'
	if (arquivo.size > limiteMb * BYTES_POR_MB) return 'ARQUIVO_ACIMA_DO_LIMITE'
	return null
}

/** As duas saídas de rede do envio, trocáveis no teste. */
interface SaidasDoEnvio {
	chamarApi: <T>(caminho: string, init?: { metodo?: 'POST'; corpo?: unknown }) => Promise<T>
	subir: (
		url: string,
		init: { method: 'PUT'; headers: Record<string, string>; body: File },
	) => Promise<Response>
}

/**
 * Registra a análise (task 65) e, com print (task 96), sobe ele antes, em dois passos como o formulário
 * da task 03: a URL assinada, o navegador manda o arquivo direto ao storage, e o registro leva a chave.
 * A API confere que o arquivo chegou (`PRINT_NAO_ENVIADO`). Sem print, é a chamada de sempre.
 */
export async function enviarAnaliseDeCredito(
	processoId: string,
	corpo: { resultado: ResultadoDoCredito; condicao?: string; descricao?: string },
	print: File | null,
	saidas: SaidasDoEnvio = { chamarApi, subir: (url, init) => fetch(url, init) },
): Promise<void> {
	let chave: string | undefined
	if (print) {
		const envio = await saidas.chamarApi<{ chave: string; url: string }>(
			`/processos-caixa/${processoId}/analise-de-credito/print/envio`,
			{ metodo: 'POST', corpo: { contentType: print.type, tamanhoBytes: print.size } },
		)
		const subida = await saidas.subir(envio.url, {
			method: 'PUT',
			headers: { 'Content-Type': print.type },
			body: print,
		})
		if (!subida.ok) throw new ErroDaApi(subida.status, 'PRINT_NAO_ENVIADO')
		chave = envio.chave
	}
	await saidas.chamarApi(`/processos-caixa/${processoId}/analise-de-credito`, {
		metodo: 'POST',
		corpo: chave ? { ...corpo, print: { chave } } : corpo,
	})
}

/** O caminho do download do print (POST, como o formulário: deixa evento). */
export const caminhoDoPrintDaAnalise = (processoId: string) =>
	`/processos-caixa/${processoId}/analise-de-credito/print`

const EXTENSAO_DO_PRINT: Record<string, string> = {
	'image/png': 'png',
	'image/jpeg': 'jpg',
	'application/pdf': 'pdf',
}

/** O nome do arquivo baixado, pela extensão do tipo que o storage devolveu. */
export const nomeDoPrint = (contentType: string) =>
	`print-da-analise.${EXTENSAO_DO_PRINT[contentType] ?? 'bin'}`

/**
 * Baixa o print da análise (task 96): `POST …/analise-de-credito/print`, como o formulário da task 03 —
 * sem finalidade nem carimbo, e auditado. Baixa direto, com o nome pelo tipo do arquivo.
 */
export async function baixarPrintDaAnalise(processoId: string): Promise<void> {
	const arquivo = await baixarArquivo(caminhoDoPrintDaAnalise(processoId), {})
	const url = URL.createObjectURL(arquivo)
	const link = document.createElement('a')
	link.href = url
	link.download = nomeDoPrint(arquivo.type)
	link.click()
	setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/**
 * O resultado numa linha: o detalhe da etapa na C02 e o valor no painel do financiamento da B08.
 * "Aprovado · 30% do imóvel · 28/09 · Rodrigo Caldas"; o condicionado leva a condição.
 */
export function resumoDoCredito(c: CreditoLido, comQuem = true): string {
	return [
		RESULTADO_DO_CREDITO[c.resultado]?.rotulo ?? c.resultado,
		c.condicao,
		comQuem ? diaMes(c.em) : null,
		comQuem ? c.por : null,
	]
		.filter(Boolean)
		.join(' · ')
}

/**
 * O detalhe do card "Próximo passo" da B16 com o crédito não aprovado (review da #185): o resultado, a
 * condição e a saída, que é pela negociação. "Condicionado: Entrada de R$ 20 mil. Sinalize…"
 *
 * A saída abre pela sinalização, e não pela troca de unidade: o `TrocarUnidade` mantém a negociação,
 * então o card continua aqui depois da troca, e mandar trocar quem acabou de trocar confunde. "Com a
 * unidade que estiver na negociação" serve a quem trocou e a quem não trocou.
 */
export function detalheDoCreditoNaoAprovado(resultado: string | null, condicao: string | null): string {
	const rotulo = resultado
		? (RESULTADO_DO_CREDITO[resultado as ResultadoDoCredito]?.rotulo ?? resultado)
		: null
	const desfecho = [rotulo, condicao?.trim().replace(/\.+$/, '')].filter(Boolean).join(': ')
	const saida =
		'Sinalize a documentação para um processo novo quando o cliente quiser seguir, com a unidade que estiver na negociação. Se ele desistir, cancele a negociação.'
	return desfecho ? `${desfecho}. ${saida}` : saida
}

/** Os erros que nenhuma nova tentativa resolve: a análise já foi registrada, ou o processo acabou. */
export const TERMINAIS_DA_ANALISE = new Set([
	'TRANSICAO_DE_PROCESSO_INVALIDA',
	'NEGOCIACAO_ENCERRADA',
	'PROCESSO_NAO_ENCONTRADO',
])

const MENSAGEM: Record<string, string> = {
	TRANSICAO_DE_PROCESSO_INVALIDA:
		'A análise de crédito deste processo já foi registrada, ou ele já andou. A tela foi atualizada.',
	NEGOCIACAO_ENCERRADA: 'A negociação foi encerrada, e o processo não recebe mais a análise.',
	PROCESSO_NAO_ENCONTRADO: 'Este processo não está mais com você.',
	ANALISE_DE_CREDITO_INVALIDA: 'Confira o resultado: o condicionado pede a condição, e os outros não levam.',
	// O print da análise (task 96).
	PRINT_INVALIDO: 'O print precisa ser uma imagem (PNG ou JPG) ou um PDF, e não pode estar vazio.',
	PRINT_NAO_ENVIADO: 'O print não chegou a ser enviado. Escolha o arquivo de novo.',
	PRINT_INEXISTENTE: 'O print desta análise não está mais disponível.',
	ARQUIVO_ACIMA_DO_LIMITE: 'O print passa do tamanho máximo de arquivo. Escolha um menor.',
	// A primeira leva, anexada e aprovada (task 105). Serve à C02 e ao Gerente: quem aprova é o correspondente.
	DOCUMENTOS_NAO_APROVADOS:
		'Os documentos da primeira leva ainda não foram aprovados pelo correspondente. Veja a aba Documentos.',
	DOCUMENTACAO_INCOMPLETA: 'Ainda faltam documentos da primeira leva. O corretor anexa na tela do cliente.',
	RENDA_NAO_DECLARADA: 'A renda do cliente não foi declarada. O corretor declara em Documentos do cliente.',
}

/**
 * O Gerente alcança qualquer processo: para ele o 404 não é "saiu das suas mãos", é o processo que não
 * existe mais (review da #185).
 */
const MENSAGEM_DO_GERENTE: Record<string, string> = {
	PROCESSO_NAO_ENCONTRADO: 'Este processo não foi encontrado. A tela foi atualizada.',
}

export function mensagemDoErroDaAnalise(erro: unknown, doGerente = false): string {
	return mensagemDaAcao(erro, e => {
		const codigo = e instanceof ErroDaApi ? e.codigo : undefined
		return (
			(codigo && doGerente ? MENSAGEM_DO_GERENTE[codigo] : undefined) ??
			(codigo ? MENSAGEM[codigo] : undefined) ??
			'Não foi possível registrar a análise. Tente de novo.'
		)
	})
}

/** O aviso verde depois de registrar. */
export function avisoDaAnalise(resultado: ResultadoDoCredito): string {
	return aprova(resultado)
		? 'Crédito aprovado. O processo segue para a simulação.'
		: 'Análise registrada. O processo foi encerrado, e o corretor foi avisado.'
}
