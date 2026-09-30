import { sql } from 'drizzle-orm'

/**
 * O processo de alias `p` que conta para a negociação: o vivo, ou o encerrado que segue dizendo onde ela
 * está — a conformidade até o contrato, e o crédito não aprovado (task 65) até um processo novo. É a
 * régua da situação da A05 (`NEGOCIACOES`) e da etiqueta do crédito na carteira (task 72): uma só, para as
 * duas nunca discordarem.
 */
export const PROCESSO_QUE_CONTA = sql`(p.encerrado_em is null or p.etapa in ('CONFORME', 'CREDITO_NAO_APROVADO'))`

/**
 * Entre os processos que contam, o mais novo; no empate do `criado_em`, o de maior id (review da #192). Sem
 * o desempate, o Postgres escolhe como quiser, e a A05 e a carteira podiam escolher cada uma o seu. As duas
 * ordenam por aqui.
 */
export const ORDEM_DO_PROCESSO_QUE_CONTA = sql`p.criado_em desc, p.id desc`

/**
 * O processo que conta de cada negociação, numa passada só sobre `processo_caixa` (não há índice por
 * `negociacao_id` fora do processo vivo: um `select` correlacionado por linha da carteira seria uma
 * varredura por cliente). Entra no `with` das carteiras (A03 e B04).
 */
export const CTE_DO_PROCESSO_QUE_CONTA = sql`processo_que_conta as (
	select distinct on (p.negociacao_id) p.negociacao_id, p.etapa
	from processo_caixa p
	where ${PROCESSO_QUE_CONTA}
	order by p.negociacao_id, ${ORDEM_DO_PROCESSO_QUE_CONTA}
)`

/**
 * A etiqueta do crédito (task 72) a partir da etapa do processo que conta, de alias `pqc`: os documentos
 * recebidos esperam a análise de crédito (task 65), e o não aprovado encerrou o processo sem encerrar a
 * negociação. Nos outros, nula.
 */
export const CREDITO_DO_PROCESSO = sql`(case pqc.etapa
	when 'DOCUMENTOS_RECEBIDOS' then 'AGUARDANDO_ANALISE'
	when 'CREDITO_NAO_APROVADO' then 'NAO_APROVADO'
end)`

/**
 * A etiqueta da linha da carteira de alias `carteira`: só na etapa "Financiamento" — a etapa mais avançada
 * (contrato, conformidade) ou mais urgente (documento faltando, troca, na B04) fala por ela.
 */
export const CREDITO_DA_LINHA = sql`(case when carteira.etapa = 'FINANCIAMENTO' then carteira.credito_do_processo end)`
