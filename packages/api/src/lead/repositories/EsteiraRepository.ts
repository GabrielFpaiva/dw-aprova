import { ENVIADO_PELA_ESTEIRA, LEAD_NA_FILA_DO_GERENTE, situacaoDoEnvio } from '@hub/repositories/envioDoLead'
import type { SituacaoDoEnvio } from '@lead/enums'
import {
	type DesfechoDaEsteira,
	type LeadNaEsteira,
	REGRAS_DA_ESTEIRA_PADRAO,
	type RegrasDaEsteira,
} from '@lead/objects'
import { GERENTE_NO_BANCO, Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { esteiraDeLeads } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { sql } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'

type Executor = Transaction | typeof db

/** Os papéis que recebem lead da esteira: o corretor e a gerente (que entra se quiser). */
const PAPEIS_DO_RODIZIO = sql.raw([Papel.CORRETOR, ...GERENTE_NO_BANCO].map(p => `'${p}'`).join(', '))

/** Quem está ou pode estar no rodízio, como a tela da esteira mostra. */
export interface PessoaDoRodizio {
	id: string
	nome: string
	papel: string
	recebeLeads: boolean
}

/** A linha da esteira de um lead, lida travada. */
export interface PassagemTravada {
	entrouEm: Date
	desfecho: DesfechoDaEsteira | null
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
 * As ações do corretor no lead que contam como o primeiro contato da cobrança: registrar o contato (B02) ou encerrar o
 * lead sem possibilidade, que também quer dizer que falou com a pessoa.
 */
export const ACOES_DE_CONTATO = ['registrar_contato', 'encerrar_sem_possibilidade'] as const

const listaSql = (valores: readonly string[]) =>
	sql.join(
		valores.map(v => sql`${v}`),
		sql`, `,
	)

/** A chave e os números da esteira; sem linha, os padrões (desligada). Sem container, como `prazosVigentes`. */
export async function regrasDaEsteiraVigentes(executor: Executor = db): Promise<RegrasDaEsteira> {
	const [linha] = await executor.select().from(esteiraDeLeads)
	if (!linha) return REGRAS_DA_ESTEIRA_PADRAO
	return {
		ligada: linha.ligada,
		ligadaEm: linha.ligadaEm,
		prazoDoAceiteMinutos: linha.prazoDoAceiteMinutos,
		tentativas: linha.tentativas,
		abreAs: linha.abreAs,
		fechaAs: linha.fechaAs,
		cobrancaMinutos: linha.cobrancaMinutos,
		avisoAGerenteMinutos: linha.avisoAGerenteMinutos,
	}
}

/**
 * A esteira automática dos leads (08/12/2026): a chave, quem está no rodízio, a passagem de cada lead e a cobrança do
 * primeiro contato. Só Drizzle: a esteira é consulta sobre a fila, que só existe no Postgres (como as rotinas).
 *
 * Travas: a da passagem é a linha do lead (`FOR UPDATE`), a mesma do `EnviarLead` da gerente. Duas passadas da rotina
 * ao mesmo tempo, ou a rotina e a gerente, se enfileiram ali, e a segunda vê o envio da primeira. Os candidatos são
 * travados com `FOR SHARE SKIP LOCKED`: quem está sendo desativado (a `DesativarUsuario` trava a linha dele) fica de fora
 * desta passada, sem espera — e sem o risco de deadlock de travar o usuário depois do lead.
 */
@injectable()
export class EsteiraRepository {
	regras(tx?: Transaction): Promise<RegrasDaEsteira> {
		return regrasDaEsteiraVigentes(tx ?? db)
	}

	/**
	 * Liga ou desliga. Ligar de novo marca `ligada_em` de novo: a régua de "só os novos" é a da última vez que ligou.
	 * Devolve se mudou: a mesma chave duas vezes não grava.
	 */
	async definirChave(ligada: boolean, por: string, agora: Date, tx: Transaction): Promise<boolean> {
		const { rows } = await tx.execute<{ ligada: boolean }>(sql`
			insert into esteira_de_leads (id, ligada, ligada_em, atualizada_em, atualizada_por)
			values (1, ${ligada}, ${ligada ? agora.toISOString() : null}, ${agora.toISOString()}, ${por})
			on conflict (id) do update set
				ligada = excluded.ligada,
				ligada_em = case when excluded.ligada and not esteira_de_leads.ligada then excluded.ligada_em
					else esteira_de_leads.ligada_em end,
				atualizada_em = excluded.atualizada_em,
				atualizada_por = excluded.atualizada_por
			where esteira_de_leads.ligada is distinct from excluded.ligada
			returning ligada
		`)
		return rows.length === 1
	}

	/** Os ativos que podem estar no rodízio (corretores e gerentes), com a chave de cada um. */
	async pessoasDoRodizio(tx?: Transaction): Promise<PessoaDoRodizio[]> {
		const { rows } = await (tx ?? db).execute<{
			id: string
			nome: string
			papel: string
			recebe_leads: boolean
		}>(sql`
			select id, nome, papel, recebe_leads from usuario
			where ativo and papel in (${PAPEIS_DO_RODIZIO})
			order by nome, id
		`)
		return rows.map(r => ({ id: r.id, nome: r.nome, papel: r.papel, recebeLeads: r.recebe_leads }))
	}

	/** A pessoa ativa que pode estar no rodízio, travada para a troca da chave; nulo se não pode. */
	async pessoaDoRodizioTravada(id: string, tx: Transaction): Promise<PessoaDoRodizio | null> {
		const { rows } = await tx.execute<{ id: string; nome: string; papel: string; recebe_leads: boolean }>(sql`
			select id, nome, papel, recebe_leads from usuario
			where id = ${id} and ativo and papel in (${PAPEIS_DO_RODIZIO})
			for no key update
		`)
		const r = rows[0]
		return r ? { id: r.id, nome: r.nome, papel: r.papel, recebeLeads: r.recebe_leads } : null
	}

	async definirRecebimento(id: string, recebe: boolean, tx: Transaction): Promise<void> {
		await tx.execute(sql`update usuario set recebe_leads = ${recebe}, updated_at = now() where id = ${id}`)
	}

	/**
	 * Põe na esteira os leads novos: nascidos depois de ela ser ligada, na fila da gerente, sem corretor e sem nenhum
	 * envio (o que a gerente mandou à mão é dela). `on conflict do nothing`: duas passadas ao mesmo tempo matriculam uma
	 * vez. Roda também fora do horário: o lead da noite entra e espera a abertura.
	 */
	async matricular(ligadaEm: Date, agora: Date): Promise<number> {
		const { rows } = await db.execute<{ lead_id: string }>(sql`
			insert into esteira_do_lead (lead_id, entrou_em)
			select l.id, ${agora.toISOString()}::timestamptz
			from lead l
				left join cliente c on c.id = l.cliente_id
			where l.created_at >= ${ligadaEm.toISOString()}::timestamptz
				and ${LEAD_NA_FILA_DO_GERENTE}
				and l.responsavel_id is null and c.corretor_id is null
				and not exists (select 1 from envio_de_lead e where e.lead_id = l.id)
			on conflict (lead_id) do nothing
			returning lead_id
		`)
		return rows.length
	}

	/** Os leads que a esteira ainda cuida, o mais antigo primeiro. */
	async abertas(): Promise<string[]> {
		const { rows } = await db.execute<{ lead_id: string }>(sql`
			select lead_id from esteira_do_lead where desfecho is null order by entrou_em, lead_id
		`)
		return rows.map(r => r.lead_id)
	}

	/** Trava o lead e a passagem dele, nessa ordem (a do `EnviarLead`). Nulo se o lead ou a passagem sumiu. */
	async travarPassagem(leadId: string, tx: Transaction): Promise<PassagemTravada | null> {
		const lead = await tx.execute(sql`select id from lead where id = ${leadId} for update`)
		if (lead.rows.length === 0) return null
		const { rows } = await tx.execute<{ entrou_em: string | Date; desfecho: DesfechoDaEsteira | null }>(sql`
			select entrou_em, desfecho from esteira_do_lead where lead_id = ${leadId} for update
		`)
		const r = rows[0]
		return r ? { entrouEm: new Date(r.entrou_em), desfecho: r.desfecho } : null
	}

	/** O lead como a esteira o vê, com os envios na ordem de nascimento e a situação pelo relógio de `agora`. */
	async leadNaEsteira(leadId: string, agora: Date, tx: Transaction): Promise<LeadNaEsteira | null> {
		const { rows } = await tx.execute<{
			cliente_id: string | null
			corretor_origem_id: string | null
			sem_responsavel: boolean
			na_fila: boolean
		}>(sql`
			select l.cliente_id, l.corretor_origem_id,
				(l.responsavel_id is null and c.corretor_id is null) as sem_responsavel,
				${LEAD_NA_FILA_DO_GERENTE} as na_fila
			from lead l left join cliente c on c.id = l.cliente_id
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
			where e.lead_id = ${leadId}
			order by e.ordem
		`)
		return {
			clienteId: lead.cliente_id,
			naFila: lead.na_fila,
			semResponsavel: lead.sem_responsavel,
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
	 * Quem pode receber agora, na ordem do rodízio: ativos, com a chave ligada, quem recebeu da esteira há mais tempo
	 * (ou nunca) primeiro, e o nome para desempatar. Travados para leitura até o fim da passada.
	 */
	async candidatos(tx: Transaction): Promise<string[]> {
		const { rows } = await tx.execute<{ id: string }>(sql`
			select u.id
			from usuario u
				left join lateral (
					select max(e.enviada_em) as ultimo
					from envio_de_lead e
					where e.corretor_id = u.id and e.enviado_por is null
				) r on true
			where u.ativo and u.recebe_leads and u.papel in (${PAPEIS_DO_RODIZIO})
			order by r.ultimo asc nulls first, u.nome, u.id
			for share of u skip locked
		`)
		return rows.map(r => r.id)
	}

	async nomeDe(usuarioId: string, tx: Transaction): Promise<string> {
		const { rows } = await tx.execute<{ nome: string }>(sql`select nome from usuario where id = ${usuarioId}`)
		return rows[0]?.nome ?? ENVIADO_PELA_ESTEIRA
	}

	async encerrar(
		leadId: string,
		desfecho: DesfechoDaEsteira,
		envioAceitoId: string | null,
		agora: Date,
		tx: Transaction,
	): Promise<void> {
		await tx.execute(sql`
			update esteira_do_lead
			set desfecho = ${desfecho}, encerrada_em = ${agora.toISOString()}, envio_aceito_id = ${envioAceitoId}
			where lead_id = ${leadId} and desfecho is null
		`)
	}

	/** Os leads aceitos pela esteira com a cobrança aberta: sem contato, sem o aviso à gerente. */
	async cobrancasAbertas(): Promise<string[]> {
		const { rows } = await db.execute<{ lead_id: string }>(sql`
			select lead_id from esteira_do_lead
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
				exists (
					select 1 from evento_auditoria a
					where a.entidade = 'lead' and a.entidade_id = l.id and a.acao in (${listaSql(ACOES_DE_CONTATO)})
						and a.autor_tipo = 'USUARIO' and a.em >= e.aceita_em
				) as contato,
				coalesce(c.corretor_id, l.responsavel_id) as responsavel
			from esteira_do_lead p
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
			sql`update esteira_do_lead set cobrado_em = ${agora.toISOString()} where lead_id = ${leadId}`,
		)
	}

	async marcarGerenteAvisada(leadId: string, agora: Date, tx: Transaction): Promise<void> {
		await tx.execute(
			sql`update esteira_do_lead set gerente_avisada_em = ${agora.toISOString()} where lead_id = ${leadId}`,
		)
	}

	async encerrarCobranca(leadId: string, agora: Date, tx: Transaction): Promise<void> {
		await tx.execute(
			sql`update esteira_do_lead set cobranca_encerrada_em = ${agora.toISOString()} where lead_id = ${leadId}`,
		)
	}
}
