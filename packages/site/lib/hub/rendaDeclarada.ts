import { valorDigitado } from './cadastroDoEstoque'
import { dinheiro } from './formatar'

/** `TipoRenda` da API (`cliente/enums`): decide se a primeira leva pede contracheque. */
export type TipoRenda = 'FORMAL' | 'INFORMAL' | 'FORMAL_E_INFORMAL'

export interface RendaDeclarada {
	tipo: TipoRenda
	valorMensalCentavos: number | null
}

export const TIPOS_DE_RENDA: { valor: TipoRenda; rotulo: string }[] = [
	{ valor: 'FORMAL', rotulo: 'Formal' },
	{ valor: 'INFORMAL', rotulo: 'Informal' },
	{ valor: 'FORMAL_E_INFORMAL', rotulo: 'Formal e informal' },
]

const ROTULO = Object.fromEntries(TIPOS_DE_RENDA.map(t => [t.valor, t.rotulo])) as Record<TipoRenda, string>

/** "Formal · R$ 2.500 por mês", ou só o tipo quando ninguém informou o valor. */
export function rotuloDaRenda(renda: RendaDeclarada): string {
	if (renda.valorMensalCentavos === null) return ROTULO[renda.tipo]
	return `${ROTULO[renda.tipo]} · ${dinheiro(String(renda.valorMensalCentavos / 100))} por mês`
}

/**
 * A máscara do valor mensal enquanto se digita: reais, com o ponto de milhar posto pela máscara, e a
 * vírgula abrindo até dois dígitos de centavos ("3500" → "R$ 3.500"; "3500,5" → "R$ 3.500,5"). Até
 * 29/09 ela preenchia pelos centavos, como app de banco, e quem digitou "3500" gravou R$ 35.
 *
 * Reformata o que ela mesma escreveu (o ponto é milhar), então digitar ou apagar mexe num dígito só.
 * Colado de fora, sem o "R$" dela e sem vírgula, o ponto seguido de um ou dois dígitos no fim é a
 * vírgula de quem escreve em inglês ("2500.50"). Sem dígito, ou só zeros, fica vazio: o valor é
 * opcional.
 */
export function mascararDinheiro(texto: string): string {
	let limpo = texto.trim()
	if (!limpo.startsWith('R$') && !limpo.includes(',')) limpo = limpo.replace(/\.(\d{1,2})$/, ',$1')
	const virgula = limpo.indexOf(',')
	const inteiro = (virgula < 0 ? limpo : limpo.slice(0, virgula)).replace(/\D/g, '').replace(/^0+/, '')
	const centavos =
		virgula < 0
			? null
			: limpo
					.slice(virgula + 1)
					.replace(/\D/g, '')
					.slice(0, 2)
	const reais = inteiro.slice(0, 10)
	if (!reais && centavos === null) return ''
	const milhar = (reais || '0').replace(/\B(?=(\d{3})+(?!\d))/g, '.')
	return centavos === null ? `R$ ${milhar}` : `R$ ${milhar},${centavos}`
}

/** A renda gravada, em centavos, como a máscara a escreveria: "R$ 2.500,50", ou "R$ 3.500" sem centavos. */
export function valorDaRendaNoCampo(centavos: number): string {
	const resto = centavos % 100
	return mascararDinheiro(
		resto ? `${Math.floor(centavos / 100)},${String(resto).padStart(2, '0')}` : String(centavos / 100),
	)
}

/**
 * O corpo de `PUT /clientes/:id/renda`. O valor é opcional (o tipo sozinho decide a checklist); quando
 * vem, os reais digitados viram centavos inteiros, que é o que a API guarda.
 */
export function corpoDaRenda(
	tipo: TipoRenda | '',
	valor: string,
): { corpo: { tipo: TipoRenda; valorMensalCentavos?: number } } | { erro: string } {
	if (!tipo) return { erro: 'Escolha o tipo de renda.' }
	if (!valor.trim()) return { corpo: { tipo } }
	// Formato brasileiro, como no cadastro do estoque: o ponto separa milhar, a vírgula os centavos.
	const decimal = valorDigitado(valor)
	const centavos = decimal === null ? 0 : Math.round(Number(decimal) * 100)
	if (centavos <= 0) return { erro: 'Use reais com até dois centavos: 2.500 ou 2.500,50.' }
	// A API guarda os centavos num inteiro de 32 bits: acima disso, a coluna estourava num 500.
	if (centavos > MAIOR_VALOR_EM_CENTAVOS)
		return { erro: 'Confira o valor: a renda mensal passa de R$ 21 milhões.' }
	return { corpo: { tipo, valorMensalCentavos: centavos } }
}

/** O maior valor que a coluna `renda_valor_centavos` (inteiro de 32 bits) guarda. */
const MAIOR_VALOR_EM_CENTAVOS = 2_147_483_647

/**
 * O que a renda muda na primeira leva (`exigencias`, na API): formal pede dois contracheques; informal, o
 * extrato bancário (task 105); as duas, os dois. O painel dizia "Formal pede dois contracheques" para
 * qualquer renda.
 */
const PRIMEIRA_LEVA_DA_RENDA: Record<TipoRenda, string> = {
	FORMAL: 'Formal pede dois contracheques na primeira leva.',
	INFORMAL: 'Informal pede o extrato bancário na primeira leva.',
	FORMAL_E_INFORMAL: 'Formal e informal pede dois contracheques e o extrato bancário na primeira leva.',
}

export function textoDaPrimeiraLeva(tipo: TipoRenda): string {
	return PRIMEIRA_LEVA_DA_RENDA[tipo]
}
