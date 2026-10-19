import { ErroDaApi } from './api'
import { textoGeralDaAcao } from './falhas'
import { dataDigitada, decimalDigitado, dinheiro } from './formatar'

/**
 * A C04 com o PDF da Caixa (spec `2026-09-24-simulacao-pdf-caixa-design.md`, §6): o que a leitura
 * do PDF devolveu vira o formulário que quem simula confere (o correspondente ou, desde a task 66, o
 * corretor na carteira dele), e o formulário vira o corpo do
 * `POST /processos-caixa/:id/simulacoes`. Sem React, para testar sem montar tela.
 *
 * O FGTS não está aqui: é documento do cliente, não valor da simulação (Gabriel, 23/09).
 */

type Formato = 'dinheiro' | 'percentual' | 'meses' | 'data' | 'texto'
export type SecaoDaSimulacao = 'RESULTADO' | 'OPERACAO'

export const CAMPOS_DA_SIMULACAO = [
	{
		campo: 'valorAvaliacao',
		rotulo: 'Valor de avaliação',
		formato: 'dinheiro',
		obrigatorio: false,
		secao: 'RESULTADO',
	},
	{
		campo: 'valorUnidade',
		rotulo: 'Valor de compra e venda',
		formato: 'dinheiro',
		obrigatorio: true,
		secao: 'RESULTADO',
	},
	{
		campo: 'valorFinanciado',
		rotulo: 'Valor financiado',
		formato: 'dinheiro',
		obrigatorio: true,
		secao: 'RESULTADO',
	},
	{ campo: 'entrada', rotulo: 'Entrada', formato: 'dinheiro', obrigatorio: true, secao: 'RESULTADO' },
	{ campo: 'subsidio', rotulo: 'Subsídio', formato: 'dinheiro', obrigatorio: true, secao: 'RESULTADO' },
	{
		campo: 'cotaMaximaPct',
		rotulo: 'Cota máxima de financiamento (%)',
		formato: 'percentual',
		obrigatorio: false,
		secao: 'RESULTADO',
	},
	{
		campo: 'comprometimentoRendaPct',
		rotulo: 'Comprometimento da renda (%)',
		formato: 'percentual',
		obrigatorio: false,
		secao: 'RESULTADO',
	},
	{ campo: 'prazoMeses', rotulo: 'Prazo (meses)', formato: 'meses', obrigatorio: true, secao: 'RESULTADO' },
	{
		campo: 'prazoMaximoMeses',
		rotulo: 'Prazo máximo (meses)',
		formato: 'meses',
		obrigatorio: false,
		secao: 'RESULTADO',
	},
	{
		campo: 'carenciaMeses',
		rotulo: 'Carência (meses)',
		formato: 'meses',
		obrigatorio: false,
		secao: 'RESULTADO',
	},
	{
		campo: 'sistemaAmortizacao',
		rotulo: 'Sistema de amortização',
		formato: 'texto',
		obrigatorio: false,
		secao: 'RESULTADO',
	},
	{ campo: 'seguradora', rotulo: 'Seguradora', formato: 'texto', obrigatorio: false, secao: 'RESULTADO' },
	{
		campo: 'tipoPagamento',
		rotulo: 'Tipo de pagamento',
		formato: 'texto',
		obrigatorio: false,
		secao: 'RESULTADO',
	},
	{
		campo: 'parcelaEstimada',
		rotulo: '1ª prestação',
		formato: 'dinheiro',
		obrigatorio: true,
		secao: 'RESULTADO',
	},
	{
		campo: 'jurosNominais',
		rotulo: 'Juros nominais',
		formato: 'texto',
		obrigatorio: false,
		secao: 'RESULTADO',
	},
	{
		campo: 'jurosEfetivos',
		rotulo: 'Juros efetivos',
		formato: 'texto',
		obrigatorio: false,
		secao: 'RESULTADO',
	},
	{
		campo: 'descontoJurosPct',
		rotulo: 'Desconto na taxa (%)',
		formato: 'percentual',
		obrigatorio: false,
		secao: 'RESULTADO',
	},
	{ campo: 'tipoPessoa', rotulo: 'Tipo de pessoa', formato: 'texto', obrigatorio: false, secao: 'OPERACAO' },
	{
		campo: 'tipoFinanciamento',
		rotulo: 'Tipo de financiamento',
		formato: 'texto',
		obrigatorio: false,
		secao: 'OPERACAO',
	},
	{ campo: 'cidade', rotulo: 'Cidade', formato: 'texto', obrigatorio: false, secao: 'OPERACAO' },
	{
		campo: 'itemProduto',
		rotulo: 'Item de produto',
		formato: 'texto',
		obrigatorio: false,
		secao: 'OPERACAO',
	},
	{
		campo: 'rendaConsiderada',
		rotulo: 'Renda bruta',
		formato: 'dinheiro',
		obrigatorio: true,
		secao: 'OPERACAO',
	},
	{
		campo: 'prazoConstrucaoMeses',
		rotulo: 'Prazo de construção (meses)',
		formato: 'meses',
		obrigatorio: false,
		secao: 'OPERACAO',
	},
	{
		campo: 'dataSimulacao',
		rotulo: 'Data da simulação',
		formato: 'data',
		obrigatorio: false,
		secao: 'OPERACAO',
	},
] as const satisfies readonly {
	campo: string
	rotulo: string
	formato: Formato
	obrigatorio: boolean
	secao: SecaoDaSimulacao
}[]

export type CampoDaSimulacao = (typeof CAMPOS_DA_SIMULACAO)[number]['campo']

export const PERGUNTAS_DA_SIMULACAO = [
	{ pergunta: 'fgtsTresAnos', rotulo: 'Possui 3 anos de trabalho sob o regime do FGTS?' },
	{ pergunta: 'subsidioAnterior', rotulo: 'Já recebeu subsídio do FGTS ou da União?' },
	{ pergunta: 'relacionamentoCaixa', rotulo: 'Tem ou gostaria de ter relacionamento com o banco?' },
	{ pergunta: 'servidorPublico', rotulo: 'Algum dos participantes é servidor público?' },
	{ pergunta: 'creditoSalarioOuPrevidencia', rotulo: 'Crédito salário no banco ou previdência?' },
	{ pergunta: 'maisDeUmComprador', rotulo: 'Mais de um comprador ou dependente?' },
	{ pergunta: 'loteAlienado', rotulo: 'O lote está alienado ou hipotecado?' },
] as const
export type PerguntaDaSimulacao = (typeof PERGUNTAS_DA_SIMULACAO)[number]['pergunta']

export type FormularioDaSimulacao = Record<CampoDaSimulacao, string> & {
	perguntas: Record<PerguntaDaSimulacao, boolean | null>
}

/** O que a leitura do PDF devolve: o formato da API, com o que faltou de fora. */
export type CamposLidos = Partial<Record<CampoDaSimulacao, string | number | null>> & {
	perguntas?: Partial<Record<PerguntaDaSimulacao, boolean>>
}

export function formularioVazio(): FormularioDaSimulacao {
	return {
		...(Object.fromEntries(CAMPOS_DA_SIMULACAO.map(c => [c.campo, ''])) as Record<CampoDaSimulacao, string>),
		perguntas: Object.fromEntries(PERGUNTAS_DA_SIMULACAO.map(p => [p.pergunta, null])) as Record<
			PerguntaDaSimulacao,
			null
		>,
	}
}

/** "24.29" → "24,29"; "80.00" → "80". */
const percentualLegivel = (decimal: string) =>
	Number(decimal).toLocaleString('pt-BR', { maximumFractionDigits: 2 })
/** "2026-09-20" → "20/09/2026". */
const dataLegivel = (iso: string) => iso.split('-').reverse().join('/')

function legivel(valor: string | number, formato: Formato): string {
	switch (formato) {
		case 'dinheiro':
			return dinheiro(String(valor))
		case 'percentual':
			return percentualLegivel(String(valor))
		case 'data':
			return dataLegivel(String(valor))
		default:
			return String(valor)
	}
}

/**
 * O formulário a partir da leitura do PDF. `doPdf` tem os campos que vieram dele — inclusive o
 * opcional que o PDF traz vazio —, para a tela marcar "do PDF". O que faltou fica vazio.
 */
export function formularioDaLeitura(campos: CamposLidos): {
	formulario: FormularioDaSimulacao
	doPdf: Set<string>
} {
	const formulario = formularioVazio()
	const doPdf = new Set<string>()
	for (const c of CAMPOS_DA_SIMULACAO) {
		if (!(c.campo in campos)) continue
		const valor = campos[c.campo]
		formulario[c.campo] = valor === null || valor === undefined ? '' : legivel(valor, c.formato)
		doPdf.add(c.campo)
	}
	for (const { pergunta } of PERGUNTAS_DA_SIMULACAO) {
		const resposta = campos.perguntas?.[pergunta]
		if (resposta === undefined) continue
		formulario.perguntas[pergunta] = resposta
		doPdf.add(`perguntas.${pergunta}`)
	}
	return { formulario, doPdf }
}

const MENSAGEM: Record<Formato, string> = {
	dinheiro: 'Valor em reais, como "R$ 342.000".',
	percentual: 'Percentual entre 0 e 100, como "29,87".',
	meses: 'Número de meses, como "360".',
	data: 'Data como "20/09/2026".',
	texto: 'Até 120 caracteres.',
}
const VAZIO = 'Preencha este campo.'

function paraApi(texto: string, formato: Formato): string | number | null {
	const t = texto.trim()
	switch (formato) {
		case 'dinheiro':
			return decimalDigitado(t)
		case 'percentual': {
			const limpo = t.replace(/%$/, '').trim().replace(',', '.')
			if (!/^\d{1,3}(\.\d{1,2})?$/.test(limpo) || Number(limpo) > 100) return null
			return Number(limpo).toFixed(2)
		}
		case 'meses': {
			const m = /^(\d{1,3})(\s*meses?)?$/i.exec(t)
			return m ? Number(m[1]) : null
		}
		case 'data': {
			const dia = dataDigitada(t)
			return dia ? t.split('/').reverse().join('-') : null
		}
		case 'texto':
			return t.length <= 120 ? t : null
	}
}

/**
 * O corpo do "Salvar", ou os erros por campo (chave como a API diz o `campo`:
 * `'valorAvaliacao'`, `'cotaMaximaPct'`, `'perguntas.servidorPublico'`).
 */
export function corpoDoFormulario(
	f: FormularioDaSimulacao,
	pdf: string,
): { corpo: Record<string, unknown> } | { erros: Record<string, string> } {
	const erros: Record<string, string> = {}
	const corpo: Record<string, unknown> = { pdf }
	for (const c of CAMPOS_DA_SIMULACAO) {
		if (!f[c.campo].trim()) {
			if (c.obrigatorio) erros[c.campo] = VAZIO
			else corpo[c.campo] = null
			continue
		}
		const valor = paraApi(f[c.campo], c.formato)
		if (valor === null) erros[c.campo] = MENSAGEM[c.formato]
		else corpo[c.campo] = valor
	}
	// Cada pergunta é opcional sozinha (spec 2026-09-28-simulacao-campos-opcionais): vazia vai `null`.
	corpo.perguntas = Object.fromEntries(
		PERGUNTAS_DA_SIMULACAO.map(({ pergunta }) => [pergunta, f.perguntas[pergunta]]),
	)
	return Object.keys(erros).length ? { erros } : { corpo }
}

/** `SIMULACAO_INVALIDA` diz qual campo a entidade recusou (nunca o valor): o erro vai para ele. */
export function erroDoCampo(erro: unknown): { campo: string; mensagem: string } | null {
	if (!(erro instanceof ErroDaApi) || erro.codigo !== 'SIMULACAO_INVALIDA') return null
	const campo = erro.detalhes.campo
	return typeof campo === 'string' ? { campo, mensagem: 'O simulador não aceita este valor. Confira.' } : null
}

const NAO_SALVOU = 'Não foi possível salvar. Confira os valores e tente de novo.'

/** As recusas do "Salvar" que não são de valor: o processo mudou, e conferir os valores não resolve. */
const ERRO_AO_SALVAR: Record<string, string> = {
	TRANSICAO_DE_PROCESSO_INVALIDA:
		'O processo não está mais na simulação. Volte ao processo e confira a etapa.',
	NEGOCIACAO_ENCERRADA: 'A negociação deste processo foi encerrada: não há mais o que registrar nele.',
	PROCESSO_NAO_ENCONTRADO: 'Este processo não está mais com você. Volte para a lista de financiamentos.',
	// task 101, A26: o PDF anexado no passo 1 não está mais no Hub, ou deixou de ser um PDF
	PDF_NAO_ENVIADO: 'O PDF da simulação não está mais no Hub. Anexe o PDF de novo antes de salvar.',
	PDF_INVALIDO: 'O PDF anexado não serve mais. Anexe o PDF da simulação de novo.',
}

/**
 * O corretor (task 66) não tem Financiamentos no menu nem a C02: os textos que mandam a um lugar o
 * mandam aos dele. O resto é o mesmo do correspondente.
 */
const ERRO_AO_SALVAR_PELO_CORRETOR: Record<string, string> = {
	TRANSICAO_DE_PROCESSO_INVALIDA:
		'O processo não está mais na simulação. Volte à negociação e confira a etapa.',
	PROCESSO_NAO_ENCONTRADO: 'Este processo não é mais da sua carteira. Volte para os clientes.',
}

/** O texto do erro do "Salvar" da C04 que não é de um campo (`erroDoCampo`) nem `PDF_JA_USADO`. */
export function mensagemDoErroAoSalvar(
	erro: unknown,
	pelo: 'CORRESPONDENTE' | 'CORRETOR' = 'CORRESPONDENTE',
): string {
	// 401, 403 e a falha depois do commit antes do mapa: quem chama direto não passa pelo `useAcao` (task 48)
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	if (!(erro instanceof ErroDaApi && erro.codigo)) return NAO_SALVOU
	const doCorretor = pelo === 'CORRETOR' ? ERRO_AO_SALVAR_PELO_CORRETOR[erro.codigo] : undefined
	return doCorretor ?? ERRO_AO_SALVAR[erro.codigo] ?? NAO_SALVOU
}

/**
 * Os erros do anexo (passos 1 a 3), na aba "Anexar PDF da Caixa". O processo que saiu do alcance
 * (404) e a negociação encerrada (409) não se resolvem tentando de novo: levam o texto do "Salvar",
 * o de quem simula (review da task 66).
 */
export function mensagemDoErroDoPdf(
	erro: unknown,
	pelo: 'CORRESPONDENTE' | 'CORRETOR' = 'CORRESPONDENTE',
): string {
	// 401, 403 e a falha depois do commit antes do mapa: quem chama direto não passa pelo `useAcao` (task 48)
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	if (!(erro instanceof ErroDaApi)) return 'Não foi possível ler o PDF. Tente de novo.'
	switch (erro.codigo) {
		case 'PROCESSO_NAO_ENCONTRADO':
		case 'NEGOCIACAO_ENCERRADA':
			return mensagemDoErroAoSalvar(erro, pelo)
		case 'PDF_NAO_RECONHECIDO':
			return 'Este PDF não é a simulação do simulador do banco.'
		case 'PDF_INVALIDO':
			return 'O arquivo não é um PDF válido.'
		case 'PDF_NAO_ENVIADO':
			return 'O envio do arquivo não terminou. Tente de novo.'
		case 'TRANSICAO_DE_PROCESSO_INVALIDA':
			return 'O processo não está mais na simulação: depois do aceite do cliente não entra simulação nova.'
		case 'ARQUIVO_ACIMA_DO_LIMITE':
			return typeof erro.detalhes.limiteMb === 'string'
				? `O arquivo passa do limite de ${erro.detalhes.limiteMb} MB.`
				: 'O arquivo passa do limite de tamanho.'
		default:
			return 'Não foi possível ler o PDF. Tente de novo.'
	}
}

/**
 * Do que a leitura do PDF não achou, só o que é obrigatório: é o que a C04 marca e pede para
 * completar. Opcional e pergunta ficam vazios sem cobrança (spec 2026-09-28-simulacao-campos-opcionais).
 */
export function obrigatoriosQueFaltaram(naoEncontrados: readonly string[]): string[] {
	return naoEncontrados.filter(chave => CAMPOS_DA_SIMULACAO.some(c => c.campo === chave && c.obrigatorio))
}

/** O rótulo da tela para uma chave da API (o "Complete: …" depois da leitura). */
export function rotuloDoCampo(chave: string): string {
	const pergunta = PERGUNTAS_DA_SIMULACAO.find(p => `perguntas.${p.pergunta}` === chave)
	if (pergunta) return pergunta.rotulo
	return CAMPOS_DA_SIMULACAO.find(c => c.campo === chave)?.rotulo ?? chave
}

/** A simulação vigente no painel "Financiamento" da B08. */
export interface SimulacaoNoPainel {
	id: string
	registradaEm: Date
	/** Quando a Caixa simulou (aaaa-mm-dd), lido do PDF; nulo na simulação antiga, sem PDF. */
	dataSimulacao: string | null
	temPdf: boolean
}

/** "Simulação pronta" na B08: o processo está em `SIMULACAO` e já há simulação registrada. */
export function simulacaoPronta(financiamento: {
	etapa: string
	simulacao: SimulacaoNoPainel | null
}): boolean {
	return financiamento.etapa === 'SIMULACAO' && financiamento.simulacao !== null
}

/**
 * O nome do arquivo baixado na B08. O `content-disposition` da API não passa pelo CORS, então quem
 * nomeia é a tela — nunca com o nome original, que é o nome do cliente. A regra é a mesma do
 * `BaixarPdfDaSimulacao`: o dia da simulação e, sem ele, o dia do registro.
 */
export function nomeDoPdfDaSimulacao(simulacao: SimulacaoNoPainel): string {
	const dia = simulacao.dataSimulacao ?? simulacao.registradaEm.toISOString().slice(0, 10)
	return `simulacao-${dia}.pdf`
}

/**
 * Entrega o arquivo escolhido e limpa o input: sem isso, escolher o mesmo PDF de novo depois de um
 * erro não dispara `change`, e a nova tentativa não acontece.
 */
export function entregarArquivo(
	input: { files: FileList | null; value: string },
	aoEscolher: ((arquivo: File) => void) | undefined,
): void {
	const arquivo = input.files?.[0]
	input.value = ''
	if (arquivo) aoEscolher?.(arquivo)
}

/**
 * A C04 do processo. `volta` é a tela do corretor de onde ele veio (a B16, com a negociação embutida),
 * e vai na URL; sem ela, a C04 volta ao lugar de sempre (task 66).
 */
export function caminhoDaSimulacao(processoId: string, volta?: string): string {
	const c04 = `/dwhub/financiamentos/${processoId}/simulacao`
	return volta ? `${c04}?volta=${encodeURIComponent(volta)}` : c04
}

/**
 * As telas do corretor de onde ele abre a C04: a B08 (negociação) e a B16 (cliente). A volta lida da
 * URL só vale se for uma delas, inteira (sem query, sem outro segmento): qualquer outra coisa seria
 * redirecionamento aberto, e cai na B08.
 */
const VOLTAS_DO_CORRETOR: readonly RegExp[] = [
	/^\/dwhub\/negociacoes\/[0-9a-fA-F-]+$/,
	/^\/dwhub\/clientes\/[0-9a-fA-F-]+$/,
]

export function voltaDaSimulacaoDoCorretor(volta: string | null | undefined, negociacaoId: string): string {
	return volta && VOLTAS_DO_CORRETOR.some(permitida => permitida.test(volta))
		? volta
		: `/dwhub/negociacoes/${negociacaoId}`
}
