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
-- "Chegou na hora do aceite" sai da trilha (`evento_auditoria`), no mesmo relógio do aceite (o `em`
-- do banco): chegou = primeiro `confirmar_anexo` ou `confirmar_documento_do_onboarding` do documento
-- até o aceite; e, na hora, estava em revisão ou aprovado. O devolvido conta como chegado se a
-- devolução (`devolver_documento`) foi depois do aceite; o que ainda está ENVIANDO ou foi ABANDONADO
-- nunca conta. Não serve `documento.enviado_em`: ele é do início do upload (`IniciarAnexo`), e um
-- anexo iniciado antes do aceite e confirmado depois passaria por chegado. Nem `revisado_em`, que é
-- relógio da aplicação.
--
-- Limites, porque o banco não guarda tudo do passado:
--   * a renda é a de hoje (o cadastro não tem histórico de renda);
--   * a trilha nasceu em 20/09/2026 (0f0c4cf), antes do aceite registrado nela (28/09, 2af32ca).
--     Documento confirmado antes dela não tem o evento: aí vale o plano B, `enviado_em` para a chegada e
--     `revisado_em` para a devolução. Como todo aceite é posterior à trilha, o plano B só decide
--     documento que já tinha chegado muito antes de qualquer aceite.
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
-- Quando cada documento chegou e foi devolvido, pela trilha; plano B nas colunas para o anterior a ela.
trilha as (
	select d.id, d.cliente_id, d.negociacao_id, d.tipo::text as tipo, d.situacao,
		coalesce(
			(select min(e.em) from evento_auditoria e
				where e.entidade = 'documento' and e.entidade_id = d.id
					and e.acao in ('confirmar_anexo', 'confirmar_documento_do_onboarding')),
			d.enviado_em
		) as chegou_em,
		coalesce(
			(select max(e.em) from evento_auditoria e
				where e.entidade = 'documento' and e.entidade_id = d.id and e.acao = 'devolver_documento'),
			d.revisado_em
		) as devolvido_em
	from documento d
	where d.situacao in ('AGUARDANDO_REVISAO', 'APROVADO', 'DEVOLVIDO')
),
chegados as (
	select x.processo_id, x.aceite_em, t.tipo, count(*)::int as quantidade
	from contexto x
	join trilha t on t.cliente_id = x.cliente_id
		and (t.negociacao_id is null or t.negociacao_id = x.negociacao_id)
		and t.chegou_em <= x.aceite_em
		and (
			t.situacao in ('AGUARDANDO_REVISAO', 'APROVADO')
			or (t.situacao = 'DEVOLVIDO' and t.devolvido_em > x.aceite_em)
		)
	group by x.processo_id, x.aceite_em, t.tipo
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
