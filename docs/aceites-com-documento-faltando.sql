-- Task 45 · aceites da simulação registrados com a primeira leva incompleta, de antes da trava.
--
-- Só leitura: nenhum UPDATE, nenhum DELETE. O Gabriel revisa caso a caso (decisão de 12/10); nada é
-- corrigido automaticamente. Rodar com a URL de produção (a senha válida está no Render), num cliente
-- SQL qualquer, por exemplo:
--   psql "$PROD_DATABASE_URL" -f docs/aceites-com-documento-faltando.sql
--
-- Uma linha por aceite (um processo refeito pela task 87 pode ter dois). A conta é a de
-- `exigencias('PRIMEIRA', renda)` e `oQueFalta` (packages/api/src/documento/objects/Exigencias.ts):
-- identidade e residência, uma de cada, e dois contracheques para a renda formal; conta o documento da
-- negociação do processo ou o sem negociação (o do app), na situação que tinha na hora do aceite.
--
-- Limites, porque o banco não guarda tudo do passado:
--   * a renda é a de hoje (o cadastro não tem histórico de renda);
--   * "chegou na hora do aceite" = enviado até o aceite e, na hora, em revisão ou aprovado. O
--     devolvido conta como chegado se a devolução (`revisado_em`) foi depois do aceite; o que ainda
--     está ENVIANDO ou foi ABANDONADO nunca conta.
with aceites as (
	select e.entidade_id as processo_id, e.em as aceite_em, e.autor_nome as aceite_por
	from evento_auditoria e
	where e.acao = 'registrar_aceite_da_simulacao' and e.entidade = 'processo_caixa'
),
contexto as (
	select a.*, p.etapa::text as etapa_atual, n.id as negociacao_id, c.id as cliente_id,
		coalesce(c.nome, 'Cliente sem nome') as cliente, c.renda_tipo::text as renda
	from aceites a
	join processo_caixa p on p.id = a.processo_id
	join negociacao n on n.id = p.negociacao_id
	join cliente c on c.id = n.cliente_id
),
exigidos as (
	select x.processo_id, x.aceite_em, t.tipo, t.quantidade
	from contexto x
	cross join lateral (
		values ('RG_CPF', 1), ('COMPROVANTE_RESIDENCIA', 1)
	) as t(tipo, quantidade)
	union all
	select x.processo_id, x.aceite_em, 'CONTRACHEQUE', 2
	from contexto x
	where x.renda in ('FORMAL', 'FORMAL_E_INFORMAL')
),
chegados as (
	select x.processo_id, x.aceite_em, d.tipo::text as tipo, count(*)::int as quantidade
	from contexto x
	join documento d on d.cliente_id = x.cliente_id
		and (d.negociacao_id is null or d.negociacao_id = x.negociacao_id)
		and d.enviado_em <= x.aceite_em
		and (
			d.situacao in ('AGUARDANDO_REVISAO', 'APROVADO')
			or (d.situacao = 'DEVOLVIDO' and d.revisado_em > x.aceite_em)
		)
	group by x.processo_id, x.aceite_em, d.tipo
),
faltando as (
	select e.processo_id, e.aceite_em,
		string_agg(e.tipo || ' (faltavam ' || (e.quantidade - coalesce(ch.quantidade, 0)) || ')', ', '
			order by e.tipo) as tipos_faltando
	from exigidos e
	left join chegados ch on ch.processo_id = e.processo_id and ch.aceite_em = e.aceite_em and ch.tipo = e.tipo
	where coalesce(ch.quantidade, 0) < e.quantidade
	group by e.processo_id, e.aceite_em
)
-- Sem renda declarada também entra: a trava de agora recusa o aceite assim (RENDA_NAO_DECLARADA).
select x.processo_id, x.cliente_id, x.cliente, x.etapa_atual, coalesce(x.renda, 'NAO_DECLARADA') as renda_hoje,
	f.tipos_faltando, x.aceite_em, x.aceite_por
from contexto x
left join faltando f on f.processo_id = x.processo_id and f.aceite_em = x.aceite_em
where f.tipos_faltando is not null or x.renda is null
order by x.aceite_em desc;
