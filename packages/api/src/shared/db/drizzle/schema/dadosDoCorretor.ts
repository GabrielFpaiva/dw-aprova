import { type SQL, sql } from 'drizzle-orm'
import { type AnyPgColumn, char, check, varchar } from 'drizzle-orm/pg-core'

/**
 * CRECI, WhatsApp e CPF do corretor (task 64, migration 0051), iguais em `convite` e `usuario`: o
 * aceite copia de um para o outro. Anuláveis, porque o corretor de antes da 0051 não os tem.
 * WhatsApp e CPF só com dígitos, como o `TelefoneSchema` e o `CPFSchema` gravam; o CRECI com o
 * `MAXIMO_DO_CRECI` de `equipe/objects/DadosDoCorretor.ts`.
 */
export const colunasDosDadosDoCorretor = () => ({
	creci: varchar('creci', { length: 20 }),
	whatsapp: varchar('whatsapp', { length: 11 }),
	cpf: char('cpf', { length: 11 }),
})

/** Os três juntos (quem tem um tem os três) e só dígitos onde a API grava só dígitos. */
export const checksDosDadosDoCorretor = (
	tabela: string,
	colunas: { creci: AnyPgColumn; whatsapp: AnyPgColumn; cpf: AnyPgColumn },
) => {
	const juntos: SQL = sql`(${colunas.creci} is null) = (${colunas.whatsapp} is null) and (${colunas.creci} is null) = (${colunas.cpf} is null)`
	return [
		check(`${tabela}_dados_do_corretor_juntos`, juntos),
		check(`${tabela}_whatsapp_so_digitos`, sql`${colunas.whatsapp} ~ '^[0-9]{10,11}$'`),
		check(`${tabela}_cpf_so_digitos`, sql`${colunas.cpf} ~ '^[0-9]{11}$'`),
	]
}
