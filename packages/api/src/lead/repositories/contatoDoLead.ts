import { type SQL, sql } from 'drizzle-orm'

/**
 * O último contato do lead (D-35), a régua da guarda de 12 meses: o nascimento, qualquer ação de alguém (o `autor_tipo`
 * que não é `SISTEMA`), a pessoa mandar a página de captura de novo (`capturar_lead`, que a página pública grava como
 * sistema), a última mensagem dela ou da equipe numa conversa da Duda ligada ao lead e o último pedido do titular. O que o
 * sistema faz sozinho (e a Duda, que é o sistema falando) não conta: senão a própria rotina adiaria a guarda. A rotina (`Candidatos.leadsSemContato`) e a trava de
 * quem apaga (`LeadRepository.travarParaApagar`) leem a mesma expressão.
 *
 * `leadId` e `criadoEm` são as colunas (ou valores) de quem chama; o `greatest` do Postgres ignora o que vier nulo.
 */
export function ultimoContatoDoLead(leadId: SQL, criadoEm: SQL): SQL {
	return sql`greatest(
		${criadoEm},
		(select max(e.em) from evento_auditoria e
			where e.entidade = 'lead' and e.entidade_id = ${leadId}
				and (e.autor_tipo <> 'SISTEMA' or e.acao = 'capturar_lead')),
		(select max(m.em) from mensagem m join conversa v on v.id = m.conversa_id
			where v.lead_id = ${leadId} and m.autor in ('PESSOA', 'EQUIPE')),
		(select max(p.recebido_em) from pedido_titular p where p.lead_id = ${leadId})
	)`
}
