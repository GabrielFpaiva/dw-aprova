import { z } from 'zod'

/** Só dígitos, com DDD: 10 (fixo) ou 11 (celular). A máscara da tela não chega ao banco. */
export const TelefoneSchema = z
	.string()
	.transform(valor => valor.replace(/\D/g, ''))
	.pipe(z.string().min(10).max(11))
