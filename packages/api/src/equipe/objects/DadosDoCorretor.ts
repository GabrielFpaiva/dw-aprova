import { BaseValueObject, CPFSchema, TelefoneSchema } from '@shared/objects'
import { z } from 'zod'

/** O tamanho de `usuario.creci` e `convite.creci` (migration 0051). */
export const MAXIMO_DO_CRECI = 20

/**
 * O número de inscrição no Conselho Regional de Corretores de Imóveis, como a pessoa escreve:
 * "12345-F", "CRECI-PB 12345", "CRECI/PB 12.345-J". Cada regional tem o seu jeito, e não há
 * dígito verificador a conferir; o que se garante é que tem número, e só letra, número, espaço,
 * ponto, hífen e barra. Caixa alta e espaço único para a busca por CRECI (task 63) achar o mesmo
 * número escrito de dois jeitos.
 */
export const CreciSchema = z
	.string()
	.transform(valor => valor.trim().replace(/\s+/g, ' ').toUpperCase())
	.pipe(
		z
			.string()
			.min(1)
			.max(MAXIMO_DO_CRECI)
			.regex(/^[0-9A-Z./ -]+$/)
			.regex(/\d/),
	)

export const DadosDoCorretorSchema = z.object({
	creci: CreciSchema,
	/** Com DDD, só dígitos. O `TelefoneSchema` do cliente: celular ou fixo com WhatsApp Business. */
	whatsapp: TelefoneSchema,
	cpf: CPFSchema,
})

export type DadosDoCorretorProps = z.infer<typeof DadosDoCorretorSchema>

/**
 * O que o convite de corretor exige além de nome e e-mail (decisão 15 da reunião de 29/09): o
 * CRECI, que a corretagem exige por lei, o WhatsApp, por onde o Gerente e o cliente falam com
 * ele, e o CPF. Os três andam juntos: quem tem um tem os três.
 */
export class DadosDoCorretor extends BaseValueObject<typeof DadosDoCorretorSchema> {
	constructor(value: { creci: string; whatsapp: string; cpf: string }) {
		super(value, DadosDoCorretorSchema, 'DADOS_DO_CORRETOR_INVALIDOS')
	}

	get creci(): string {
		return this.value.creci
	}

	get whatsapp(): string {
		return this.value.whatsapp
	}

	get cpf(): string {
		return this.value.cpf
	}

	/** Pelos campos: o `equals` da base compara referência, e aqui o valor é um objeto. */
	override equals(outro: DadosDoCorretor): boolean {
		return this.creci === outro.creci && this.whatsapp === outro.whatsapp && this.cpf === outro.cpf
	}
}

/** A linha de `convite` ou `usuario`: sem CRECI, sem dados (o `CHECK` da 0051 anda com os três juntos). */
export function dadosDoCorretorDaLinha(linha: {
	creci: string | null
	whatsapp: string | null
	cpf: string | null
}): DadosDoCorretor | null {
	if (linha.creci === null || linha.whatsapp === null || linha.cpf === null) return null
	return new DadosDoCorretor({ creci: linha.creci, whatsapp: linha.whatsapp, cpf: linha.cpf })
}

/** O contrário, para o `insert`. */
export function linhaDosDadosDoCorretor(dados: DadosDoCorretor | null): {
	creci: string | null
	whatsapp: string | null
	cpf: string | null
} {
	return { creci: dados?.creci ?? null, whatsapp: dados?.whatsapp ?? null, cpf: dados?.cpf ?? null }
}
