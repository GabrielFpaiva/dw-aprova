import { type SQL, sql } from 'drizzle-orm'

/**
 * O texto da preferência de andar (task 93, reunião de 08/10), como a tela mostra, a partir da expressão
 * `coluna` (a `preferencia_andar` de um interesse, negociação ou CTE, ou o campo de um evento).
 */
export const preferenciaDescrita = (coluna: string): string =>
	`case ${coluna} when 'TERREO' then 'Térreo' when 'INTERMEDIARIO' then 'Andar intermediário' when 'ULTIMO' then 'Último andar' end`

/**
 * O "imóvel" da linha: "Residencial Atlântico · A · 101" no que veio de antes, com unidade, e
 * "Residencial Atlântico · Térreo" no novo (task 93), que aponta o empreendimento e a preferência de andar.
 * `e` é o empreendimento juntado pelo `empreendimento_id` da origem; `u`, a unidade por `left join`.
 */
export const alvoDescrito = (e: string, u: string, origem: string): SQL =>
	sql.raw(
		`${e}.nome || ' · ' || coalesce(${u}.bloco || ' · ' || ${u}.numero, ${preferenciaDescrita(`${origem}.preferencia_andar`)})`,
	)
