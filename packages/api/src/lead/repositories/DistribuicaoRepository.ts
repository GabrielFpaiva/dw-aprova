import {
	ENVIADO_PELA_DISTRIBUICAO,
	LEAD_NA_FILA_DO_GERENTE,
	situacaoDoEnvio,
} from '@hub/repositories/envioDoLead'
import type { SituacaoDoEnvio } from '@lead/enums'
import {
	type CandidatoNaDistribuicao,
	type DesfechoDaDistribuicao,
	type LeadNaDistribuicao,
	type PausadoPor,
	REGRAS_DA_DISTRIBUICAO_PADRAO,
	type RegrasDaDistribuicao,
} from '@lead/objects'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { distribuicaoDeLeads } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { type SQL, sql } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { leadsDaFusao } from './leadsDaFusao'

type Executor = Transaction | typeof db

/**
 * Quem recebe lead da distribuição: o corretor ativo (21/12). A gerente não entra sozinha: com a disponibilidade
 * automática, entrar por padrão a faria receber lead sem ter pedido.
 */
const PAPEL_DA_DISTRIBUICAO = Papel.CORRETOR

/** Um corretor como a distribuição o vê: a pausa, e o que a gerente acompanha na equipe. */
export interface PessoaDaDistribuicao {
	id: string
	nome: string
	pausadaAte: Date | null
	pausadaPor: PausadoPor | null
}

export interface PessoaNaEquipe extends PessoaDaDistribuicao {
	/** Os leads que ele aceitou hoje (dia de João Pessoa), da distribuição ou da gerente. */
	leadsHoje: number
	/** A média do tempo de aceite nos últimos 30 dias, em segundos; nula sem aceite no período. */
	tempoDeAceiteSegundos: number | null
	/** Tem envio esperando o aceite dele agora. */
	aguardandoAceite: boolean
}

/** Há quantos dias o tempo de aceite da equipe é medido. */
const DIAS_DO_TEMPO_DE_ACEITE = 30

const pessoa = (r: {
	id: string
	nome: string
	pausada_ate: string | Date | null
	pausada_por: string | null
}) => ({
	id: r.id,
	nome: r.nome,
	pausadaAte: r.pausada_ate ? new Date(r.pausada_ate) : null,
	pausadaPor: (r.pausada_por as PausadoPor | null) ?? null,
})

/**
 * O envio que o corretor ainda pode responder no relógio de `agora`: sem resposta e no prazo. É o que deixa o corretor
 * "ocupado" (não recebe outro lead) e o que a reserva confere.
 */
const envioEsperando = (corretor: ReturnType<typeof sql>, agora: Date) => sql`exists (
	select 1 from envio_de_lead e
	where e.corretor_id = ${corretor} and e.aceita_em is null and e.recusada_em is null
		and e.expira_em > ${agora.toISOString()}::timestamptz
)`

/** Sem pausa em vigor no relógio de `agora`: a pausa que passou da hora não vale (volta sozinho, sem gravação). */
const semPausa = (agora: Date) =>
	sql`(u.distribuicao_pausada_ate is null or u.distribuicao_pausada_ate <= ${agora.toISOString()}::timestamptz)`

/**
 * O envio que não dava para aceitar não é perdido (review da #439): a gerente o tirou ao mandar o lead à mão ou ao
 * movê-lo enquanto ele esperava (`retiradoPelaGerente`: o envio dela nascido até o fim do prazo, ou o evento dela com o
 * envio em `dados.retirado`, no lead ou num lead da captura fundido nele: `leadsDaFusao`), ou o lead saiu da fila ou ganhou
 * corretor por outro caminho com ele ainda como a última tentativa (negociação aberta, encerrado, vínculo a cliente com
 * corretor). Se o lead tivesse continuado aceitável depois do prazo, a passada seguinte o teria mandado a outro, e este
 * não seria o último. O lead que saiu da fila depois de outro aceitar não salva quem perdeu antes: há envio depois. Nem o
 * que voltou à gerente (`DEVOLVIDO`) e só depois ganhou corretor ou saiu da fila (N1, revisão 2 da #439): a passagem
 * fechou porque ele continuava aceitável no prazo.
 *
 * shortcut: o lead que sai da fila no minuto entre o fim do prazo e a passada seguinte fecha como `FORA_DA_FILA` e
 * perdoa o envio; resolver isso pede a hora de cada mudança do lead, o que nenhuma tabela guarda hoje.
 */
const naoDavaParaAceitar = sql`(
	exists (
		select 1 from envio_de_lead m
		where m.lead_id = e.lead_id and m.ordem > e.ordem and m.enviado_por is not null and m.enviada_em <= e.expira_em
	)
	or exists (
		select 1 from evento_auditoria a
		where a.entidade = 'lead' and a.entidade_id in ${leadsDaFusao(sql`e.lead_id`)}
			and a.dados -> 'retirado' ->> 'envioId' = e.id::text
	)
	or (
		not exists (select 1 from envio_de_lead d where d.lead_id = e.lead_id and d.ordem > e.ordem)
		-- N1 (revisão 2 da #439): o lead que voltou à gerente (DEVOLVIDO) já tinha passado o prazo aceitável; o que
		-- aconteceu com ele depois não perdoa o envio perdido. Pelo evento da devolução, que a fusão não apaga (a
		-- passagem da captura some com o lead dela, e a do lead que fica se reabre: passarAoLead). Só a devolução
		-- de depois deste envio: a de uma passagem anterior nada diz dele
		and not exists (select 1 from distribuicao_do_lead p where p.lead_id = e.lead_id and p.desfecho = 'DEVOLVIDO')
		and not exists (
			select 1 from evento_auditoria a
			where a.entidade = 'lead' and a.entidade_id in ${leadsDaFusao(sql`e.lead_id`)}
				and a.acao = 'devolver_lead_a_gerente'
				and a.em >= e.enviada_em
		)
		and exists (
			select 1 from lead l left join cliente c on c.id = l.cliente_id
			where l.id = e.lead_id
				and (not ${LEAD_NA_FILA_DO_GERENTE} or l.responsavel_id is not null or c.corretor_id is not null)
		)
	)
)`

/**
 * A gerente já mexeu no lead, ou num lead da captura fundido nele (N6, revisão 2 da #439): o "Avançar para…"/"Voltar
 * para…" (`forcar_etapa`, junção com a #441) ou o contato registrado (`registrar_contato`, decisão de 22/12). O lead que
 * ela moveu é dela: não entra na distribuição (`matricular`) nem segue nela depois da fusão (`leadNaDistribuicao`).
 */
const movidoPelaGerente = (leadId: SQL) => sql`exists (
	select 1 from evento_auditoria a
	where a.entidade = 'lead' and a.entidade_id in ${leadsDaFusao(leadId)}
		and a.acao in ('forcar_etapa', 'registrar_contato')
)`

/**
 * Perdeu os últimos `perdidos` envios da distribuição sem responder, no relógio de `agora`: o prazo venceu (a recusa e o
 * aceite são resposta). Só contam os envios depois da última pausa: quem volta não sai de novo pelos mesmos. Nem o que
 * não dava para aceitar (`naoDavaParaAceitar`). É a régua da pausa automática (`quemPerdeuEnvios`) e a que tira o
 * corretor dos candidatos (`candidatos`): o envio que vence no meio da passada, depois de a pausa ser conferida, não
 * deixa o corretor receber outro lead antes de sair.
 */
const perdeuSeguidos = (agora: Date, perdidos: number) => sql`${perdidos} = (
	select count(*) filter (where r.aceita_em is null and r.recusada_em is null)
	from (
		select e.aceita_em, e.recusada_em from envio_de_lead e
		where e.corretor_id = u.id and e.enviado_por is null
			and (e.aceita_em is not null or e.recusada_em is not null
				or e.expira_em <= ${agora.toISOString()}::timestamptz)
			and (u.distribuicao_pausada_em is null or e.enviada_em > u.distribuicao_pausada_em)
			and not ${naoDavaParaAceitar}
		order by e.enviada_em desc
		limit ${perdidos}
	) r
)`

/**
 * O que a fusão fez com a passagem do lead da captura (`passarAoLead`): passou ao lead que fica (a distribuição ou a
 * cobrança segue com ele), acabou ali (o lead que fica já tinha a passagem aceita), ou não havia o que passar.
 */
export type PassagemNaFusao = 'PASSOU' | 'ACABOU' | null

/**
 * As duas passagens aceitas na fusão: fica a do lead do cliente quando ela é a do responsável pelo lead que fica e a da
 * captura não é, ou quando as duas são dele e a do cliente foi aceita antes (a cobrança conta do primeiro aceite, e o
 * contato feito desde ele encerra). Senão fica a da captura: quem não é o responsável não é cobrado.
 */
function ficaADoCliente(
	doCliente: { corretor_id: string | null; aceita_em: string | Date | null },
	daCaptura: { corretor_id: string | null; aceita_em: string | Date | null },
	responsavelId: string | null,
): boolean {
	const doResponsavel = (p: typeof doCliente) => responsavelId !== null && p.corretor_id === responsavelId
	if (doResponsavel(doCliente) !== doResponsavel(daCaptura)) return doResponsavel(doCliente)
	return new Date(doCliente.aceita_em ?? 0).getTime() <= new Date(daCaptura.aceita_em ?? 0).getTime()
}

/** A linha da distribuição de um lead, lida travada. */
export interface PassagemTravada {
	entrouEm: Date
	desfecho: DesfechoDaDistribuicao | null
}

/** A cobrança do primeiro contato de um lead aceito, lida travada. */
export interface CobrancaTravada {
	envioId: string
	corretorId: string
	corretorNome: string
	clienteId: string | null
	aceitaEm: Date
	cobrado: boolean
	gerenteAvisada: boolean
	/** O corretor registrou o contato depois do aceite. */
	contatoRegistrado: boolean
	/** Quem é o responsável hoje: a gerente pode ter passado o lead a outro. */
	responsavelAtualId: string | null
}

/**
 * O que conta como o primeiro contato da cobrança, feito por qualquer pessoa da equipe depois do aceite (review da
 * #439): no próprio lead, registrar o contato (B02), liberar a continuação, encerrar sem possibilidade ou forçar a etapa
 * (a gerente no lugar do corretor); no cliente do lead, abrir negociação ou agendar e registrar visita. Tudo isso quer
 * dizer que alguém falou com a pessoa.
 *
 * `forcar_etapa` é o "Avançar para…"/"Voltar para…" da #441: no lead e na negociação. Todos são conferidos contra o
 * catálogo da auditoria no teste.
 */
export const ACOES_DE_CONTATO_NO_LEAD = [
	'registrar_contato',
	'liberar_continuacao',
	'encerrar_sem_possibilidade',
	'forcar_etapa',
] as const

export const ACOES_DE_CONTATO_NO_CLIENTE = [
	'iniciar_negociacao',
	'abrir_negociacao_direta',
	'agendar_visita',
	'reagendar_visita',
	'registrar_desfecho_da_visita',
	'forcar_etapa',
] as const

const listaSql = (valores: readonly string[]) =>
	sql.join(
		valores.map(v => sql`${v}`),
		sql`, `,
	)

/** A chave e os números da distribuição; sem linha, os padrões (desligada). Sem container, como `prazosVigentes`. */
export async function regrasDaDistribuicaoVigentes(executor: Executor = db): Promise<RegrasDaDistribuicao> {
	const [linha] = await executor.select().from(distribuicaoDeLeads)
	if (!linha) return REGRAS_DA_DISTRIBUICAO_PADRAO
	return {
		ligada: linha.ligada,
		ligadaEm: linha.ligadaEm,
		prazoDoAceiteMinutos: linha.prazoDoAceiteMinutos,
		tentativas: linha.tentativas,
		abreAs: linha.abreAs,
		fechaAs: linha.fechaAs,
		cobrancaMinutos: linha.cobrancaMinutos,
		avisoAGerenteMinutos: linha.avisoAGerenteMinutos,
		perdidosParaPausar: linha.perdidosParaPausar,
		semNinguemMinutos: linha.semNinguemMinutos,
	}
}

/**
 * A distribuição automática dos leads (08/12/2026, refeita em 21/12): as regras, a pausa de cada corretor, a passagem de
 * cada lead e a cobrança do primeiro contato. Só Drizzle: a distribuição é consulta sobre a fila, que só existe no
 * Postgres (como as rotinas).
 *
 * Travas: a da passagem é a linha do lead (`FOR UPDATE`), a mesma do `EnviarLead` da gerente. Duas passadas da rotina
 * ao mesmo tempo, ou a rotina e a gerente, se enfileiram ali, e a segunda vê o envio da primeira. Os candidatos são
 * travados com `FOR SHARE SKIP LOCKED`: quem está sendo desativado (a `DesativarUsuario` trava a linha dele) fica de fora
 * desta passada, sem espera — e sem o risco de deadlock de travar o usuário depois do lead. O corretor escolhido é
 * reservado com uma trava de sessão (`reservar`): duas passadas com leads diferentes não mandam dois envios a ele.
 */
@injectable()
export class DistribuicaoRepository {
	regras(tx?: Transaction): Promise<RegrasDaDistribuicao> {
		return regrasDaDistribuicaoVigentes(tx ?? db)
	}

	/** Os corretores ativos, com a pausa de cada um e o que a gerente acompanha (21/12), por nome. */
	async equipe(agora: Date, tx?: Transaction): Promise<PessoaNaEquipe[]> {
		const { rows } = await (tx ?? db).execute<{
			id: string
			nome: string
			pausada_ate: string | Date | null
			pausada_por: string | null
			leads_hoje: number | string
			tempo_de_aceite: number | string | null
			aguardando: boolean
		}>(sql`
			select u.id, u.nome, u.distribuicao_pausada_ate as pausada_ate, u.distribuicao_pausada_por as pausada_por,
				(select count(*) from envio_de_lead e
					where e.corretor_id = u.id and e.aceita_em is not null
						and (e.aceita_em at time zone 'America/Fortaleza')::date
							= (${agora.toISOString()}::timestamptz at time zone 'America/Fortaleza')::date
				) as leads_hoje,
				(select avg(extract(epoch from e.aceita_em - e.enviada_em)) from envio_de_lead e
					where e.corretor_id = u.id and e.aceita_em is not null
						and e.aceita_em > ${agora.toISOString()}::timestamptz - make_interval(days => ${DIAS_DO_TEMPO_DE_ACEITE})
				) as tempo_de_aceite,
				${envioEsperando(sql`u.id`, agora)} as aguardando
			from usuario u
			where u.ativo and u.papel = ${PAPEL_DA_DISTRIBUICAO}
			order by u.nome, u.id
		`)
		return rows.map(r => ({
			...pessoa(r),
			leadsHoje: Number(r.leads_hoje),
			tempoDeAceiteSegundos: r.tempo_de_aceite === null ? null : Math.round(Number(r.tempo_de_aceite)),
			aguardandoAceite: r.aguardando,
		}))
	}

	/** O corretor ativo, com a pausa; nulo para quem não está na distribuição (outro papel, desativado). */
	async pessoa(id: string, tx?: Transaction): Promise<PessoaDaDistribuicao | null> {
		const { rows } = await (tx ?? db).execute<{
			id: string
			nome: string
			pausada_ate: string | Date | null
			pausada_por: string | null
		}>(sql`
			select u.id, u.nome, u.distribuicao_pausada_ate as pausada_ate, u.distribuicao_pausada_por as pausada_por
			from usuario u where u.id = ${id} and u.ativo and u.papel = ${PAPEL_DA_DISTRIBUICAO}
		`)
		return rows[0] ? pessoa(rows[0]) : null
	}

	/**
	 * Os corretores ativos entre `ids`, travados para a troca da pausa, na ordem do id (duas gerentes pausando em lote ao
	 * mesmo tempo travam na mesma ordem, sem deadlock).
	 */
	async pessoasTravadas(ids: readonly string[], tx: Transaction): Promise<PessoaDaDistribuicao[]> {
		if (ids.length === 0) return []
		const { rows } = await tx.execute<{
			id: string
			nome: string
			pausada_ate: string | Date | null
			pausada_por: string | null
		}>(sql`
			select u.id, u.nome, u.distribuicao_pausada_ate as pausada_ate, u.distribuicao_pausada_por as pausada_por
			from usuario u
			where u.id in (${listaSql(ids)}) and u.ativo and u.papel = ${PAPEL_DA_DISTRIBUICAO}
			order by u.id
			for no key update
		`)
		return rows.map(pessoa)
	}

	/** Pausa até `ate`, marcando quando começou e quem pausou. */
	async pausar(id: string, por: PausadoPor, agora: Date, ate: Date, tx: Transaction): Promise<void> {
		await tx.execute(sql`
			update usuario set distribuicao_pausada_em = ${agora.toISOString()}, distribuicao_pausada_ate = ${ate.toISOString()},
				distribuicao_pausada_por = ${por}, updated_at = now()
			where id = ${id}
		`)
	}

	/** Volta antes da hora: a pausa termina agora (a data de início fica, e os envios perdidos de antes não contam). */
	async voltar(id: string, agora: Date, tx: Transaction): Promise<void> {
		await tx.execute(sql`
			update usuario set distribuicao_pausada_ate = ${agora.toISOString()}, updated_at = now()
			where id = ${id} and distribuicao_pausada_ate > ${agora.toISOString()}::timestamptz
		`)
	}

	/**
	 * Quem recebendo perdeu os últimos `perdidos` envios da distribuição sem responder (o prazo venceu; a recusa e o
	 * aceite são resposta). Só contam os envios depois da última pausa: quem volta não sai de novo pelos mesmos.
	 * `corretorId` restringe a um (a releitura com a linha travada).
	 */
	async quemPerdeuEnvios(
		agora: Date,
		perdidos: number,
		corretorId?: string,
		tx?: Transaction,
	): Promise<string[]> {
		const { rows } = await (tx ?? db).execute<{ id: string }>(sql`
			select u.id from usuario u
			where u.ativo and u.papel = ${PAPEL_DA_DISTRIBUICAO} and ${semPausa(agora)}
				${corretorId ? sql`and u.id = ${corretorId}` : sql``}
				and ${perdeuSeguidos(agora, perdidos)}
			order by u.id
		`)
		return rows.map(r => r.id)
	}

	/** Trava a linha do corretor para a pausa automática (a releitura vem depois, com `quemPerdeuEnvios`). */
	async travarPessoa(id: string, tx: Transaction): Promise<void> {
		await tx.execute(sql`select id from usuario where id = ${id} for no key update`)
	}

	/**
	 * Põe na distribuição os leads novos: nascidos depois de ela ser ligada, na fila da gerente, sem corretor e sem nenhum
	 * envio (o que a gerente mandou à mão é dela) e sem o "Avançar para…"/"Voltar para…" dela (`forcar_etapa`, junção com a
	 * #441) nem o contato que ela registrou (`registrar_contato`, decisão de 22/12), nele ou num lead da captura fundido
	 * nele (`movidoPelaGerente`): o lead que ela já moveu é dela. `on conflict do nothing`: duas passadas ao mesmo tempo matriculam uma
	 * vez. Roda também fora do horário: o lead da noite entra e espera a abertura.
	 */
	async matricular(ligadaEm: Date, agora: Date): Promise<number> {
		const { rows } = await db.execute<{ lead_id: string }>(sql`
			insert into distribuicao_do_lead (lead_id, entrou_em)
			select l.id, ${agora.toISOString()}::timestamptz
			from lead l
				left join cliente c on c.id = l.cliente_id
			where l.created_at >= ${ligadaEm.toISOString()}::timestamptz
				and ${LEAD_NA_FILA_DO_GERENTE}
				and l.responsavel_id is null and c.corretor_id is null
				and not exists (select 1 from envio_de_lead e where e.lead_id = l.id)
				and not ${movidoPelaGerente(sql`l.id`)}
			on conflict (lead_id) do nothing
			returning lead_id
		`)
		return rows.length
	}

	/**
	 * Os leads que a distribuição ainda cuida, o mais antigo primeiro: os da noite entram juntos e saem na ordem em que
	 * chegaram, um por corretor livre.
	 */
	async abertas(): Promise<string[]> {
		const { rows } = await db.execute<{ lead_id: string }>(sql`
			select p.lead_id from distribuicao_do_lead p join lead l on l.id = p.lead_id
			where p.desfecho is null
			order by p.entrou_em, l.created_at, p.lead_id
		`)
		return rows.map(r => r.lead_id)
	}

	/** Trava o lead e a passagem dele, nessa ordem (a do `EnviarLead`). Nulo se o lead ou a passagem sumiu. */
	async travarPassagem(leadId: string, tx: Transaction): Promise<PassagemTravada | null> {
		const lead = await tx.execute(sql`select id from lead where id = ${leadId} for update`)
		if (lead.rows.length === 0) return null
		const { rows } = await tx.execute<{
			entrou_em: string | Date
			desfecho: DesfechoDaDistribuicao | null
		}>(sql`
			select entrou_em, desfecho from distribuicao_do_lead where lead_id = ${leadId} for update
		`)
		const r = rows[0]
		return r ? { entrouEm: new Date(r.entrou_em), desfecho: r.desfecho } : null
	}

	/**
	 * O lead como a distribuição o vê, com os envios desde que ele entrou nela, na ordem de nascimento, e a situação pelo
	 * relógio de `agora`. Só os de desde a entrada: o lead que ficou numa fusão (`passarAoLead`) traz os envios de antes
	 * dele, que não são tentativas desta passagem. `movidoPelaGerente`: o envio à mão de qualquer época, ou o que a gerente
	 * fez nele ou no lead da captura fundido nele (N6, revisão 2 da #439): a fusão traz a passagem de um lado e o que a
	 * gerente fez do outro.
	 */
	async leadNaDistribuicao(leadId: string, agora: Date, tx: Transaction): Promise<LeadNaDistribuicao | null> {
		const { rows } = await tx.execute<{
			cliente_id: string | null
			corretor_origem_id: string | null
			sem_responsavel: boolean
			na_fila: boolean
			entrou_em: string | Date
			movido_pela_gerente: boolean
		}>(sql`
			select l.cliente_id, l.corretor_origem_id, p.entrou_em,
				(l.responsavel_id is null and c.corretor_id is null) as sem_responsavel,
				${LEAD_NA_FILA_DO_GERENTE} as na_fila,
				(
					${movidoPelaGerente(sql`l.id`)}
					or exists (select 1 from envio_de_lead m where m.lead_id = l.id and m.enviado_por is not null)
				) as movido_pela_gerente
			from lead l
				join distribuicao_do_lead p on p.lead_id = l.id
				left join cliente c on c.id = l.cliente_id
			where l.id = ${leadId}
		`)
		const lead = rows[0]
		if (!lead) return null
		const envios = await tx.execute<{
			id: string
			corretor_id: string
			automatico: boolean
			situacao: SituacaoDoEnvio
			ativo: boolean
		}>(sql`
			select e.id, e.corretor_id, e.enviado_por is null as automatico, ${situacaoDoEnvio(agora)} as situacao,
				u.ativo
			from envio_de_lead e join usuario u on u.id = e.corretor_id
			where e.lead_id = ${leadId} and e.enviada_em >= ${new Date(lead.entrou_em).toISOString()}::timestamptz
			order by e.ordem
		`)
		return {
			clienteId: lead.cliente_id,
			entrouEm: new Date(lead.entrou_em),
			naFila: lead.na_fila,
			semResponsavel: lead.sem_responsavel,
			movidoPelaGerente: lead.movido_pela_gerente,
			corretorDoLinkId: lead.corretor_origem_id,
			envios: envios.rows.map(e => ({
				id: e.id,
				corretorId: e.corretor_id,
				automatico: e.automatico,
				situacao: e.situacao,
				corretorAtivo: e.ativo,
			})),
		}
	}

	/**
	 * Quem está recebendo agora, na ordem do rodízio: corretores ativos sem pausa em vigor, quem recebeu da distribuição
	 * há mais tempo (ou nunca) primeiro, e o nome para desempatar. `ocupado`: tem envio esperando o aceite. Quem já perdeu
	 * `perdidos` envios seguidos fica de fora, mesmo antes de a pausa automática ser gravada (a próxima passada a grava).
	 *
	 * Os livres são travados para leitura até o fim da passada (`FOR SHARE SKIP LOCKED`), sem espera e sem o risco de
	 * deadlock de travar o usuário depois do lead. O corretor de linha travada por outra transação (a desativação, a
	 * pausa da gerente, a pausa automática de outra passada) continua na lista, como `travado` (review da #439): ele
	 * existe, só não dá para mandar a ele agora. Sumir com ele fazia a passada ler "acabaram os corretores" e devolver o
	 * lead antes das tentativas; travado, o lead espera a vez dele, e a próxima passada decide.
	 */
	async candidatos(agora: Date, perdidos: number, tx: Transaction): Promise<CandidatoNaDistribuicao[]> {
		const { rows } = await tx.execute<{ id: string; ocupado: boolean }>(sql`
			select u.id, ${envioEsperando(sql`u.id`, agora)} as ocupado
			from usuario u
				left join lateral (
					select max(e.enviada_em) as ultimo
					from envio_de_lead e
					where e.corretor_id = u.id and e.enviado_por is null
				) r on true
			where u.ativo and u.papel = ${PAPEL_DA_DISTRIBUICAO} and ${semPausa(agora)}
				and not ${perdeuSeguidos(agora, perdidos)}
			order by r.ultimo asc nulls first, u.nome, u.id
		`)
		if (rows.length === 0) return []
		const livres = await tx.execute<{ id: string }>(sql`
			select u.id from usuario u
			where u.id in (${listaSql(rows.map(r => r.id))})
				and u.ativo and u.papel = ${PAPEL_DA_DISTRIBUICAO} and ${semPausa(agora)}
			for share of u skip locked
		`)
		/** Relido com a trava: quem foi pausado ou desativado entre as duas leituras fica como travado, e espera. */
		const naMao = new Set(livres.rows.map(r => r.id))
		return rows.map(r => ({ id: r.id, ocupado: r.ocupado, travado: !naMao.has(r.id) }))
	}

	/**
	 * Reserva o corretor para um envio desta passada: a trava de sessão dele (`pg_try_advisory_xact_lock`, até o fim da
	 * transação) e, com ela, a releitura de que ele não tem envio esperando, num comando depois da trava. Duas passadas com leads diferentes que
	 * escolheram o mesmo corretor: só uma reserva; a outra vê a trava tomada (ou, depois do commit da primeira, o envio
	 * dela) e escolhe outro. Sem espera: `try`, e falso.
	 */
	async reservar(corretorId: string, agora: Date, tx: Transaction): Promise<boolean> {
		const trava = await tx.execute<{ travou: boolean }>(sql`
			select pg_try_advisory_xact_lock(hashtextextended(${`distribuicao:${corretorId}`}, 0)) as travou
		`)
		if (trava.rows[0]?.travou !== true) return false
		/** Outro comando, com a trava na mão: a foto dele já vê o envio de quem a segurava antes e confirmou. */
		const { rows } = await tx.execute<{ ocupado: boolean }>(sql`
			select ${envioEsperando(sql`${corretorId}::uuid`, agora)} as ocupado
		`)
		return rows[0]?.ocupado === false
	}

	async nomeDe(usuarioId: string, tx: Transaction): Promise<string> {
		const { rows } = await tx.execute<{ nome: string }>(sql`select nome from usuario where id = ${usuarioId}`)
		return rows[0]?.nome ?? ENVIADO_PELA_DISTRIBUICAO
	}

	async encerrar(
		leadId: string,
		desfecho: DesfechoDaDistribuicao,
		envioAceitoId: string | null,
		agora: Date,
		tx: Transaction,
	): Promise<void> {
		await tx.execute(sql`
			update distribuicao_do_lead
			set desfecho = ${desfecho}, encerrada_em = ${agora.toISOString()}, envio_aceito_id = ${envioAceitoId}
			where lead_id = ${leadId} and desfecho is null
		`)
	}

	/**
	 * A fusão do lead da captura no lead do cliente (`VincularLeadAoCliente`, task 75), antes de o da captura sumir (a
	 * passagem dele iria junto, em cascata). Os dois leads chegam travados (`FOR UPDATE`, na ordem do vínculo), como a
	 * passada da rotina os trava. `responsavelId`: quem fica com o lead depois do vínculo (o corretor do cliente).
	 *
	 * - A passagem aberta da captura passa ao lead que fica, para a distribuição seguir com ele (os envios já passaram, e
	 *   contam como as tentativas feitas; review da #439): sem passagem no lead que fica, ela muda de lead; com uma
	 *   aberta, vale a entrada mais antiga; com uma encerrada, a da captura toma o lugar.
	 * - A aceita passa também (N5, revisão 2 da #439): a cobrança do primeiro contato mora nela e segue o corretor que
	 *   aceitou, contando do aceite dele. Ela toma o lugar da passagem do lead que fica, menos se as duas foram aceitas e a
	 *   do lead que fica é a do responsável (`ficaADoCliente`).
	 * - Com o lead que fica já aceito, a aberta da captura acaba ali: o lead já tem corretor. Devolve `ACABOU`, e o
	 *   vínculo registra (`distribuicaoEncerrada`), em vez de a passagem sumir sem rastro.
	 * - A encerrada de outro jeito (devolvida, manual, fora da fila) some com o lead: o que ela dizia continua nos eventos,
	 *   e a leitura segue a fusão (`leadsDaFusao`).
	 */
	async passarAoLead(
		deLeadId: string,
		paraLeadId: string,
		responsavelId: string | null,
		tx: Transaction,
	): Promise<PassagemNaFusao> {
		const { rows } = await tx.execute<{
			lead_id: string
			entrou_em: string | Date
			desfecho: DesfechoDaDistribuicao | null
			corretor_id: string | null
			aceita_em: string | Date | null
		}>(sql`
			select p.lead_id, p.entrou_em, p.desfecho, e.corretor_id, e.aceita_em
			from distribuicao_do_lead p left join envio_de_lead e on e.id = p.envio_aceito_id
			where p.lead_id in (${deLeadId}, ${paraLeadId})
			order by p.lead_id
			for update of p
		`)
		const daCaptura = rows.find(r => r.lead_id === deLeadId)
		const doCliente = rows.find(r => r.lead_id === paraLeadId)
		if (!daCaptura) return null
		const capturaAceita = daCaptura.desfecho === 'ACEITO'
		if (daCaptura.desfecho !== null && !capturaAceita) return null

		const mudarDeLead = sql`update distribuicao_do_lead set lead_id = ${paraLeadId} where lead_id = ${deLeadId}`
		if (!doCliente) {
			await tx.execute(mudarDeLead)
			return 'PASSOU'
		}
		const clienteAceita = doCliente.desfecho === 'ACEITO'
		if (capturaAceita) {
			if (clienteAceita && ficaADoCliente(doCliente, daCaptura, responsavelId)) return 'ACABOU'
			await tx.execute(sql`delete from distribuicao_do_lead where lead_id = ${paraLeadId}`)
			await tx.execute(mudarDeLead)
			return 'PASSOU'
		}
		/** A passagem aceita do lead que fica guarda a cobrança dele: não se reabre (o lead já tem corretor). */
		if (clienteAceita) return 'ACABOU'
		const entrouEm = new Date(daCaptura.entrou_em).toISOString()
		await tx.execute(
			doCliente.desfecho === null
				? sql`
					update distribuicao_do_lead set entrou_em = least(entrou_em, ${entrouEm}::timestamptz)
					where lead_id = ${paraLeadId}
				`
				: sql`
					update distribuicao_do_lead
					set entrou_em = ${entrouEm}::timestamptz, desfecho = null, encerrada_em = null, envio_aceito_id = null,
						cobrado_em = null, gerente_avisada_em = null, cobranca_encerrada_em = null
					where lead_id = ${paraLeadId}
				`,
		)
		await tx.execute(sql`delete from distribuicao_do_lead where lead_id = ${deLeadId}`)
		return 'PASSOU'
	}

	/** Os leads aceitos pela distribuição com a cobrança aberta: sem contato, sem o aviso à gerente. */
	async cobrancasAbertas(): Promise<string[]> {
		const { rows } = await db.execute<{ lead_id: string }>(sql`
			select lead_id from distribuicao_do_lead
			where desfecho = 'ACEITO' and cobranca_encerrada_em is null and gerente_avisada_em is null
			order by encerrada_em, lead_id
		`)
		return rows.map(r => r.lead_id)
	}

	/** A cobrança do lead, com o lead e a passagem travados (`travarPassagem` antes). Nula sem envio aceito. */
	async cobranca(leadId: string, tx: Transaction): Promise<CobrancaTravada | null> {
		const { rows } = await tx.execute<{
			envio_id: string
			corretor_id: string
			corretor_nome: string
			cliente_id: string | null
			aceita_em: string | Date
			cobrado: boolean
			gerente_avisada: boolean
			contato: boolean
			responsavel: string | null
		}>(sql`
			select e.id as envio_id, e.corretor_id, u.nome as corretor_nome, l.cliente_id, e.aceita_em,
				p.cobrado_em is not null as cobrado, p.gerente_avisada_em is not null as gerente_avisada,
				(
					exists (
						select 1 from evento_auditoria a
						where a.entidade = 'lead' and a.entidade_id in ${leadsDaFusao(sql`l.id`)}
							and a.acao in (${listaSql(ACOES_DE_CONTATO_NO_LEAD)})
							and a.autor_tipo = 'USUARIO' and a.em >= e.aceita_em
					)
					or (l.cliente_id is not null and exists (
						select 1 from evento_auditoria a
						where a.cliente_id = l.cliente_id and a.acao in (${listaSql(ACOES_DE_CONTATO_NO_CLIENTE)})
							and a.autor_tipo = 'USUARIO' and a.em >= e.aceita_em
					))
				) as contato,
				coalesce(c.corretor_id, l.responsavel_id) as responsavel
			from distribuicao_do_lead p
				join envio_de_lead e on e.id = p.envio_aceito_id
				join usuario u on u.id = e.corretor_id
				join lead l on l.id = p.lead_id
				left join cliente c on c.id = l.cliente_id
			where p.lead_id = ${leadId} and e.aceita_em is not null
		`)
		const r = rows[0]
		if (!r) return null
		return {
			envioId: r.envio_id,
			corretorId: r.corretor_id,
			corretorNome: r.corretor_nome,
			clienteId: r.cliente_id,
			aceitaEm: new Date(r.aceita_em),
			cobrado: r.cobrado,
			gerenteAvisada: r.gerente_avisada,
			contatoRegistrado: r.contato,
			responsavelAtualId: r.responsavel,
		}
	}

	async marcarCobrado(leadId: string, agora: Date, tx: Transaction): Promise<void> {
		await tx.execute(
			sql`update distribuicao_do_lead set cobrado_em = ${agora.toISOString()} where lead_id = ${leadId}`,
		)
	}

	async marcarGerenteAvisada(leadId: string, agora: Date, tx: Transaction): Promise<void> {
		await tx.execute(
			sql`update distribuicao_do_lead set gerente_avisada_em = ${agora.toISOString()} where lead_id = ${leadId}`,
		)
	}

	async encerrarCobranca(leadId: string, agora: Date, tx: Transaction): Promise<void> {
		await tx.execute(
			sql`update distribuicao_do_lead set cobranca_encerrada_em = ${agora.toISOString()} where lead_id = ${leadId}`,
		)
	}
}
