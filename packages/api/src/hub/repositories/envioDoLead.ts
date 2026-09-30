import { ESTADOS_NA_FILA_DO_GERENTE } from '@lead/enums'
import { ETAPAS_ENCERRADAS } from '@shared/db/drizzle/schema'
import { type SQL, sql } from 'drizzle-orm'

/** `('A', 'B')` com os valores como parâmetros. */
const umaLista = (valores: readonly string[]) =>
	sql`(${sql.join(
		valores.map(v => sql`${v}`),
		sql`, `,
	)})`

/**
 * O lead de alias `l` está na fila do Gerente (A02): estado da fila e sem negociação viva. É a mesma régua
 * que o `EnviarLead` e o `AceitarLead` conferem (`garantirNaFilaDoGerente`, task 63): a A02 e os envios da
 * B02 leem daqui, para nunca oferecerem o que o usecase recusa.
 */
export const LEAD_NA_FILA_DO_GERENTE = sql`(
	l.estado in ${umaLista(ESTADOS_NA_FILA_DO_GERENTE)}
	and not exists (
		select 1 from negociacao n
		where n.cliente_id = l.cliente_id and n.etapa not in ${umaLista(ETAPAS_ENCERRADAS)}
	)
)`

/**
 * A situação do envio de alias `e` (task 63), calculada na leitura com o `agora` da aplicação — nunca o
 * `now()` do banco, que é outro relógio e, na transação, a hora em que ela começou. A mesma regra de
 * `EnvioDoLead.situacao`: a resposta vale sobre o relógio, e no prazo exato o envio já expirou.
 */
export const situacaoDoEnvio = (agora: Date): SQL => sql`(case
	when e.aceita_em is not null then 'ACEITO'
	when e.recusada_em is not null then 'RECUSADO'
	when e.expira_em > ${agora.toISOString()}::timestamptz then 'AGUARDANDO'
	else 'EXPIRADO'
end)`

/** O envio de alias `e` espera o aceite: sem resposta e antes do prazo. */
export const envioAguardando = (agora: Date): SQL =>
	sql`(e.aceita_em is null and e.recusada_em is null and e.expira_em > ${agora.toISOString()}::timestamptz)`
