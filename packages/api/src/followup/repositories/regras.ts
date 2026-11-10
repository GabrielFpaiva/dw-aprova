import { type SQL, sql } from 'drizzle-orm'

/**
 * As duas regras do follow-up que dependem de outras tabelas, escritas uma vez e usadas por toda leitura
 * (a lista, a fila do dia do corretor, a rotina das 8 h, o repositório). `f` é o alias de `follow_up`.
 */

/**
 * O corretor do follow-up (decisão 4 da supertask de 29/09): "volta sempre ao corretor de origem; sem
 * ele, ao responsável". De origem é `lead.corretor_origem_id` (task 60), o responsável é
 * `cliente.corretor_id`; cada um só vale ativo. O de origem só vale ainda corretor; o responsável, corretor ou a
 * gerente que vende (task 118, passo 3: ela vê os dela no modo corretor). A gerente de origem não vale: quem foi
 * promovida depois de passar a carteira (`TransferirCarteira` não muda o de origem) tiraria o follow-up do corretor
 * que ficou com o cliente. O cliente que ela cadastra é dela pelo responsável. Nenhum dos dois: `null`, e o
 * follow-up é do Gerente — que vê todos.
 *
 * Quando a task 63 der responsável ao lead da captura (`lead.responsavel_id`), o cliente que nasce
 * dele já terá `cliente.corretor_id` no aceite; se não tiver, entra aqui como terceira opção.
 */
export const DONO_DO_FOLLOW_UP: SQL = sql`coalesce(
	(select u.id from lead l join usuario u on u.id = l.corretor_origem_id
		where l.cliente_id = f.cliente_id and u.ativo and u.papel = 'CORRETOR'),
	(select u.id from cliente c join usuario u on u.id = c.corretor_id
		where c.id = f.cliente_id and u.ativo and u.papel in ('CORRETOR', 'GERENTE'))
)`

/**
 * O cliente voltou a negociar depois do follow-up: uma negociação ou um processo da Caixa nascidos
 * depois dele. O `criado_em` do follow-up e o do processo são do relógio da aplicação (a entidade os
 * grava), e o `created_at` da negociação é do banco: a diferença entre os dois relógios é de segundos, e
 * o que se compara aqui é o que aconteceu dias depois (o cliente que voltou). Monótono de propósito: um processo novo que também tem o crédito recusado não "desretoma" o
 * follow-up antigo — ele é encerrado e o novo toma o lugar (`agendarFollowUp`).
 */
export const RETOMADO: SQL = sql`(
	exists (select 1 from negociacao rn where rn.cliente_id = f.cliente_id and rn.created_at > f.criado_em)
	or exists (
		select 1 from processo_caixa rp join negociacao rpn on rpn.id = rp.negociacao_id
		where rpn.cliente_id = f.cliente_id and rp.criado_em > f.criado_em
	)
)`
