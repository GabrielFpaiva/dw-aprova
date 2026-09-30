import { z } from 'zod'

/** Só dígitos, com DDD: 10 (fixo) ou 11 (celular). A máscara da tela não chega ao banco. */
export const TelefoneSchema = z
	.string()
	.transform(valor => valor.replace(/\D/g, ''))
	.pipe(z.string().min(10).max(11))

/**
 * O WhatsApp copiado do perfil vem com o DDI: "+55 83 99876-5432" (review da #183). O 55 sai só na
 * frente de 12 ou 13 dígitos, que é o número brasileiro com DDI. 55 também é DDD (Rio Grande do Sul):
 * com 10 ou 11 dígitos, o 55 da frente é o DDD e o número fica como veio.
 */
export const semDdi = (valor: string) => {
	const digitos = valor.replace(/\D/g, '')
	return (digitos.length === 12 || digitos.length === 13) && digitos.startsWith('55')
		? digitos.slice(2)
		: digitos
}

/**
 * O `TelefoneSchema` que aceita o DDI 55 na frente (a captura, task 60). A página de captura do site
 * (task 61) valida com a mesma regra, e o teste dela importa este schema para as duas não divergirem
 * (`packages/site/lib/captura.test.ts`): por isso ele mora aqui, longe do usecase e do banco.
 */
export const TelefoneComDdiSchema = z.string().transform(semDdi).pipe(TelefoneSchema)
