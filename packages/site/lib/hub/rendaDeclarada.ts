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
 * A máscara do valor mensal enquanto se digita: só dígitos, preenchendo pelos centavos, como em app
 * de banco ("250050" → "R$ 2.500,50"). Reformata o que já estava mascarado, então apagar um
 * caractere tira um dígito. Sem dígito, ou só zeros, fica vazio: o valor é opcional.
 */
export function mascararDinheiro(texto: string): string {
	const digitos = texto.replace(/\D/g, '').replace(/^0+/, '').slice(0, 12)
	if (!digitos) return ''
	const centavos = digitos.padStart(3, '0')
	const reais = centavos.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
	return `R$ ${reais},${centavos.slice(-2)}`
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
 * O que a renda muda na primeira leva (`exigencias`, na API): formal pede dois contracheques; informal
 * não pede documento de renda nela, e o extrato vem na segunda. O painel dizia "Formal pede dois
 * contracheques" para qualquer renda.
 */
export function textoDaPrimeiraLeva(tipo: TipoRenda): string {
	return tipo === 'INFORMAL'
		? 'Informal não pede contracheque na primeira leva; o extrato bancário vem na segunda.'
		: 'Formal pede dois contracheques na primeira leva.'
}
