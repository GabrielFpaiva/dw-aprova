import { ErroDaApi } from './api'
import { mensagemDaAcao } from './falhas'

/** O que `GET /hub/gerente/desempenho` devolve (`DesempenhoDosCorretoresOutputSchema`, na API). */
export interface DesempenhoLido {
	mes: string
	totais: { meta: number; vendas: number; vgv: string; comissao: string; vendasSemComissao: number }
	corretores: {
		id: string
		nome: string
		ativo: boolean
		/** Ausente na API de antes da task 118: recebe meta, como sempre. */
		recebeMeta?: boolean
		meta: number | null
		vendas: number
		vgv: string
		comissao: string
		vendasSemComissao: number
	}[]
}

/** O limite da meta, o mesmo da entidade `MetaDeVenda` da API (um teste lê o arquivo de lá). */
export const QUANTIDADE_DA_META = { minimo: 1, maximo: 999 } as const

/**
 * A leitura do painel (task 73). Rota nova, só em `/hub/gerente`: a API de antes não tem nenhuma das
 * duas, então o apelido `/hub/dono` de `CAMINHOS_DO_GERENTE` não ajudaria.
 */
export function caminhoDoDesempenho(mes: string): string {
	return `/hub/gerente/desempenho?mes=${encodeURIComponent(mes)}`
}

const MESES = [
	'janeiro',
	'fevereiro',
	'março',
	'abril',
	'maio',
	'junho',
	'julho',
	'agosto',
	'setembro',
	'outubro',
	'novembro',
	'dezembro',
] as const

const partes = (mes: string) => {
	const [ano = '0', numero = '1'] = mes.split('-')
	return { ano: Number(ano), numero: Number(numero) }
}

const texto = (ano: number, numero: number) => `${ano}-${String(numero).padStart(2, '0')}`

/** O mês de Fortaleza (-03:00 o ano inteiro) que contém o instante, como o `Mes` da API. */
export function mesDoInstante(instante: Date): string {
	const local = new Date(instante.getTime() - 3 * 60 * 60 * 1000)
	return texto(local.getUTCFullYear(), local.getUTCMonth() + 1)
}

/** "setembro de 2026". */
export function rotuloDoMes(mes: string): string {
	const { ano, numero } = partes(mes)
	return `${MESES[numero - 1] ?? mes} de ${ano}`
}

const deslocar = (mes: string, meses: number) => {
	const { ano, numero } = partes(mes)
	const indice = ano * 12 + (numero - 1) + meses
	return texto(Math.floor(indice / 12), (indice % 12) + 1)
}

/**
 * Os meses do seletor: o seguinte (para definir a meta antes de o mês começar), o corrente e os onze
 * de antes — um ano para comparar. Do mais novo ao mais velho.
 */
export function mesesDoSeletor(atual: string): { id: string; rotulo: string }[] {
	return Array.from({ length: 13 }, (_, i) => deslocar(atual, 1 - i)).map(mes => ({
		id: mes,
		rotulo: rotuloDoMes(mes),
	}))
}

/** O mês corrente e os seguintes aceitam meta; o que acabou, não (a regra da entidade da API). */
export function mesAberto(mes: string, agora: Date): boolean {
	return mes >= mesDoInstante(agora)
}

/** A meta como a pessoa digitou. Vazio tira a meta. */
export function metaDigitada(digitado: string): { quantidade: number | null } | { erro: string } {
	const limpo = digitado.trim()
	if (limpo === '') return { quantidade: null }
	const n = /^\d{1,3}$/.test(limpo) ? Number(limpo) : Number.NaN
	if (!(n >= QUANTIDADE_DA_META.minimo && n <= QUANTIDADE_DA_META.maximo))
		return { erro: `A meta vai de ${QUANTIDADE_DA_META.minimo} a ${QUANTIDADE_DA_META.maximo} vendas.` }
	return { quantidade: n }
}

/** "3 de 4 · 75%"; sem meta, "2 · sem meta". `batida` pinta a linha de verde. */
export function progressoDaMeta(vendas: number, meta: number | null): { texto: string; batida: boolean } {
	if (meta === null) return { texto: `${vendas} · sem meta`, batida: false }
	return { texto: `${vendas} de ${meta} · ${Math.round((vendas / meta) * 100)}%`, batida: vendas >= meta }
}

const MENSAGEM: Record<string, string> = {
	META_DE_MES_ENCERRADO: 'Este mês já acabou, e a meta dele não muda mais.',
	CORRETOR_INATIVO: 'Este corretor foi desativado e não recebe meta nova.',
	CORRETOR_NAO_ENCONTRADO: 'Este corretor não está mais na equipe de corretores.',
	META_ALTERADA_POR_OUTRO: 'Outra pessoa mudou esta meta agora. Confira o valor atual antes de salvar.',
	META_SEM_MUDANCA: 'A meta já está com esse valor.',
	META_INVALIDA: `A meta vai de ${QUANTIDADE_DA_META.minimo} a ${QUANTIDADE_DA_META.maximo} vendas.`,
	ENTRADA_INVALIDA: `A meta vai de ${QUANTIDADE_DA_META.minimo} a ${QUANTIDADE_DA_META.maximo} vendas.`,
}

/** O texto da recusa do "Definir meta", no diálogo. */
export function mensagemDoErroDaMeta(erro: unknown): string {
	return mensagemDaAcao(erro, e =>
		e instanceof ErroDaApi && e.codigo && MENSAGEM[e.codigo]
			? (MENSAGEM[e.codigo] as string)
			: 'Não foi possível salvar a meta. Tente de novo.',
	)
}
