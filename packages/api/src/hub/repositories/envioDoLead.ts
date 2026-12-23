import { ESTADOS_NA_FILA_DO_GERENTE } from '@lead/enums'
import { REGRAS_DA_DISTRIBUICAO_PADRAO } from '@lead/objects'
import { GERENTE_NO_BANCO } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { ETAPAS_ENCERRADAS } from '@shared/db/drizzle/schema'
import { type SQL, sql } from 'drizzle-orm'

/** `('A', 'B')` com os valores como parâmetros. */
export const umaLista = (valores: readonly string[]) =>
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

/**
 * O que a pessoa procura e o título do anúncio, da conversa mais recente da Duda com o lead `l` (task 130.7): a
 * mesma conversa que o lead aberto mostra (`LeituraDoLeadAberto`). Só estas duas colunas: a renda e a restrição do
 * nome estão na mesma linha, e o corretor não as vê antes de aceitar.
 */
export const CONVERSA_DO_ENVIO: SQL = sql`left join lateral (
	select q.interesse, q.anuncio_titulo from conversa q
	where q.lead_id = l.id
	order by q.created_at desc, q.id desc
	limit 1
) conversa_do_envio on true`

/**
 * O anúncio como o corretor o lê (task 130.7): o título que veio na conversa e, sem ele, o do lead. A Duda grava o do
 * lead como "número · título" (`EntregarLead`); o número não diz nada a quem lê e sai, e só o número é nulo.
 */
export function anuncioDoEnvio(titulo: string | null, doLead: string | null): string | null {
	return titulo?.trim() || doLead?.replace(/^\d+(?: · |$)/, '').trim() || null
}

/** Quanto tempo o envio respondido (recusado ou expirado) fica na linha da A02 depois do fim. */
export const ENVIO_RESPONDIDO_NA_LINHA_HORAS = 24

/**
 * O último envio do lead `l` (task 63), com a situação pelo relógio desta leitura: o `left join lateral`
 * `envio` que a fila do Gerente (A02) usa na lista e na contagem — a ordem de nascimento (`ordem`), e não a
 * hora com o uuid de desempate (review do Codex na #189). `fim` é o da resposta: a recusa ou o prazo.
 */
export const ULTIMO_ENVIO_DO_LEAD = (agora: Date): SQL => sql`left join lateral (
	select ${situacaoDoEnvio(agora)} as situacao, ue.nome as corretor, e.enviada_em, e.expira_em, e.aceita_em, e.corretor_id,
		coalesce(e.recusada_em, e.expira_em) as fim,
		-- a distribuição automática (21/12): o envio dela e qual tentativa ele é, para a A02 dizer "2 de 3"
		e.enviado_por is null as automatico,
		(select count(*) from envio_de_lead t
			where t.lead_id = e.lead_id and t.enviado_por is null and t.ordem <= e.ordem) as tentativa
	from envio_de_lead e join usuario ue on ue.id = e.corretor_id
	where e.lead_id = l.id
	order by e.ordem desc
	limit 1
) envio on true`

/** As colunas de `distribuicaoDoEnvio`, sobre o alias `envio` (`ULTIMO_ENVIO_DO_LEAD`). */
export const DISTRIBUICAO_DO_ENVIO = sql`envio.automatico as envio_automatico, envio.tentativa as envio_tentativa,
	coalesce((select d.tentativas from distribuicao_de_leads d), ${REGRAS_DA_DISTRIBUICAO_PADRAO.tentativas}) as tentativas_da_distribuicao`

export type LinhaDaDistribuicao = {
	envio_automatico: boolean | null
	envio_tentativa: number | string | null
	tentativas_da_distribuicao: number
}

/** "2 de 3", no envio da distribuição automática; nulo no da gerente. */
export const distribuicaoDoEnvio = (l: LinhaDaDistribuicao) =>
	l.envio_automatico
		? { tentativa: Number(l.envio_tentativa), de: Number(l.tentativas_da_distribuicao) }
		: null

/**
 * O último envio (alias `envio`, `ULTIMO_ENVIO_DO_LEAD`) fica na linha da A02 enquanto ainda diz algo sobre
 * o lead de hoje (review da #189; antes, o "Rafael recusou" ficava para sempre). O aceito nunca (o
 * responsável já diz). O aguardando sempre. O recusado e o expirado, por 24 h depois do fim (a recusa, ou o
 * prazo) e só se quem o recebeu não é o responsável de hoje (`responsavel`) — a carteira pode ter chegado a
 * ele por outro caminho (a transferência da A11). A mudança de responsável não tem data gravada; as 24 h são
 * o teto de um aviso que o Gerente já teve tempo de ver. A linha e os filtros "expirado" e "recusado" (task
 * 76) leem daqui: uma regra só, em SQL.
 */
export const ENVIO_NA_LINHA = (agora: Date, responsavel: SQL): SQL => sql`(case
	when envio.situacao = 'AGUARDANDO' then true
	when envio.situacao is null or envio.situacao = 'ACEITO' or envio.fim is null then false
	when envio.corretor_id = ${responsavel} then false
	else ${agora.toISOString()}::timestamptz - envio.fim < make_interval(hours => ${ENVIO_RESPONDIDO_NA_LINHA_HORAS})
end)`

type Destinatario = { id: string; nome: string; email: string }

/** Quem o "Enviar lead" oferece: a mesma resposta na A02 e na esteira. */
export async function quemRecebeOLead(
	gerenteId: string,
): Promise<{ paraEnviar: Destinatario[]; voce: Destinatario | null }> {
	/** A gerente que pede, quando ativa (task 118). */
	const {
		rows: [voce],
	} = await db.execute<Destinatario>(sql`
		select u.id, u.nome, u.email from usuario u
		where u.id = ${gerenteId} and u.papel in (${sql.join(
			GERENTE_NO_BANCO.map(p => sql`${p}`),
			sql`, `,
		)}) and u.ativo
	`)

	/**
	 * Para quem o Gerente envia (task 63): o corretor ativo e a outra gerente ativa, o que o `EnviarLead` aceita (a
	 * outra aceita no modo corretor, pendência `118-envio-a-outra-gerente`). A própria é o `voce`.
	 */
	const { rows: paraEnviar } = await db.execute<Destinatario>(sql`
		select u.id, u.nome, u.email from usuario u
		where u.ativo and u.id <> ${gerenteId} and (u.papel = 'CORRETOR' or u.papel in (${sql.join(
			GERENTE_NO_BANCO.map(p => sql`${p}`),
			sql`, `,
		)}))
		order by u.nome, u.id
	`)

	return { paraEnviar, voce: voce ?? null }
}

/**
 * Quem enviou, na B02, quando quem enviou foi a distribuição automática (08/12/2026; o nome é de 21/12): o envio dela não
 * tem pessoa por trás (`enviado_por` nulo).
 */
export const ENVIADO_PELA_DISTRIBUICAO = 'Distribuição automática'
