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
	return { corpo: { tipo, valorMensalCentavos: centavos } }
}
