import { randomInt } from 'node:crypto'
import { BaseValueObject } from '@shared/objects'
import { z } from 'zod'

/**
 * Crockford já tira `I`, `L`, `O` e `U`. Tiramos também o `0` e o `1`: a spec pede um código
 * sem ambiguidade visual, e o par `0/O` só deixa de confundir se os dois saírem — manter o
 * zero apenas move o erro de digitação para o outro lado.
 *
 * Sobram 30 símbolos. Em seis posições são 30⁶ ≈ 729 milhões de combinações, folgado para
 * uma imobiliária e curto o bastante para caber num link ditado por telefone.
 */
export const ALFABETO = '23456789ABCDEFGHJKMNPQRSTVWXYZ'
export const TAMANHO_DO_CODIGO = 6

export const CodigoCorretorSchema = z
	.string()
	.length(TAMANHO_DO_CODIGO)
	.regex(new RegExp(`^[${ALFABETO}]+$`))

/**
 * O código permanente que identifica o corretor no link do lead.
 *
 * Não é o `id`: o `id` é uuid, e uuid não se dita por telefone nem cabe num QR impresso em
 * cartão. Uma vez emitido não muda — trocar quebraria todo link já enviado por WhatsApp.
 */
export class CodigoCorretor extends BaseValueObject<typeof CodigoCorretorSchema> {
	constructor(value: string) {
		super(value, CodigoCorretorSchema, 'CODIGO_CORRETOR_INVALIDO')
	}

	/**
	 * `randomInt` do `node:crypto`, e não `Math.random()`: o código vai num link que atribui
	 * o lead a uma pessoa, então adivinhar o código de outro corretor é roubar o lead dele.
	 */
	static gerar(): CodigoCorretor {
		let sorteado = ''
		for (let i = 0; i < TAMANHO_DO_CODIGO; i++) {
			sorteado += ALFABETO[randomInt(ALFABETO.length)]
		}

		return new CodigoCorretor(sorteado)
	}
}
