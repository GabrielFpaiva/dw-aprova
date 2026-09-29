import { TipoRenda } from '@cliente/enums'
import type { DomainErrors } from '@cliente/errors'
import { BaseError } from '@shared/types/BaseError'

/**
 * O maior valor que a coluna `renda_valor_centavos` (inteiro de 32 bits) guarda. Os schemas de entrada
 * param aqui: acima, o banco recusava com um 500 (review da varredura do corretor).
 */
export const MAIOR_RENDA_EM_CENTAVOS = 2_147_483_647

export interface RendaProps {
	tipo: TipoRenda
	/** Renda mensal bruta somada, em centavos. Opcional: o cadastro rápido declara só o tipo. */
	valorMensalCentavos: number | null
}

/**
 * O que o cliente declara de renda (spec `2026-09-28-documentos-em-duas-levas-design.md`). O valor
 * não é conferido contra o contracheque: quem confere é o correspondente, na simulação.
 */
export class RendaDeclarada {
	private constructor(
		readonly tipo: TipoRenda,
		readonly valorMensalCentavos: number | null,
	) {}

	static criar({
		tipo,
		valorMensalCentavos = null,
	}: {
		tipo: TipoRenda
		valorMensalCentavos?: number | null
	}): RendaDeclarada {
		if (!Object.values(TipoRenda).includes(tipo)) {
			throw new BaseError<DomainErrors>('RENDA_INVALIDA', { tipo })
		}
		if (valorMensalCentavos !== null && !(Number.isInteger(valorMensalCentavos) && valorMensalCentavos > 0)) {
			throw new BaseError<DomainErrors>('RENDA_INVALIDA', { valorMensalCentavos })
		}
		return new RendaDeclarada(tipo, valorMensalCentavos)
	}

	props(): RendaProps {
		return { tipo: this.tipo, valorMensalCentavos: this.valorMensalCentavos }
	}
}
