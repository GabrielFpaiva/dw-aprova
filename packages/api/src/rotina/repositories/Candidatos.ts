import { RETOMADO } from '@followup/repositories'
import { ultimoContatoDoLead } from '@lead/repositories/contatoDoLead'
import { db } from '@shared/db/drizzle'
import { ETAPAS_ENCERRADAS, eventoAuditoria, mensagem } from '@shared/db/drizzle/schema'
import { and, eq, inArray, lt, sql } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'

export interface ProcessoParado {
	processoId: string
	clienteId: string
	/** O último movimento: o maior entre criação, atualização e evento de alguém da equipe. */
	desde: Date
}

export interface AnexoAbandonado {
	documentoId: string
	clienteId: string
	/** Quando a linha nasceu `ENVIANDO`, junto com a URL assinada. */
	enviadoEm: Date
}

export interface LembreteDevido {
	lembreteId: string
	visitaId: string
	clienteId: string
	tipo: string
	enviarEm: Date
	/** Quando a visita começa. É o que dá hora ao texto do aviso. */
	inicioEm: Date
	/** O que a equipe escreveu ao cancelar. É o que o cliente lê no aviso de cancelamento. */
	motivo: string | null
}

export interface ClienteSemContato {
	clienteId: string
	/** O último registro da equipe: o maior entre a criação do cliente e os eventos de usuário. */
	desde: Date
}

/**
 * Quem está parado há mais do que o prazo e ainda não foi sinalizado por esta parada.
 *
 * Evento `SISTEMA` não conta como movimento — senão o próprio sinal zeraria o relógio. A exclusão
 * do que já foi sinalizado compara o `desde` em ISO, montado aqui pelo mesmo caminho que o sinal
 * grava; quem arbitra execução simultânea é o índice `evento_sinal_unico`.
 */
export abstract class Candidatos {
	abstract processosParados(limite: Date): Promise<ProcessoParado[]>
	abstract clientesSemContato(limite: Date): Promise<ClienteSemContato[]>
	/** Os `ENVIANDO` nascidos antes de `limite` — uploads que o navegador nunca confirmou. */
	abstract anexosAbandonados(limite: Date): Promise<AnexoAbandonado[]>
	/** Os pedidos do titular com cópia vencida em `agora` — a guarda de 7 dias acabou. */
	abstract copiasVencidas(agora: Date): Promise<string[]>
	/**
	 * Os avisos de visita devidos: os `PENDENTE` com `enviar_em` vencido, mais os `ENVIANDO` que
	 * alguém tomou antes de `limiteDaReivindicacao` e nunca concluiu — processo que caiu no meio.
	 */
	abstract lembretesDevidos(agora: Date, limiteDaReivindicacao: Date): Promise<LembreteDevido[]>
	/**
	 * Os follow-ups vivos (ativos, não retomados) com o próximo contato até `hoje` e ainda não avisados
	 * para essa data — o mais atrasado primeiro. Quem arbitra duas execuções é a trava da linha.
	 */
	abstract followUpsDoDia(hoje: string): Promise<string[]>
	/** As conversas da Duda com mensagem mandada antes de `limite`: a guarda da D-9 acabou. */
	abstract conversasComMensagemAntesDe(limite: Date): Promise<string[]>
	/**
	 * Os leads sem cliente sem contato desde `limite` (D-35), sem envio esperando aceite em `agora` nem pedido do titular em
	 * aberto: os que a guarda de 12 meses tira. O mais antigo primeiro.
	 */
	abstract leadsSemContato(limite: Date, agora: Date): Promise<string[]>
}

const ENCERRADAS = sql.raw(ETAPAS_ENCERRADAS.map(etapa => `'${etapa}'`).join(', '))

/** O `desde` como o sinal grava, e como a exclusão compara. */
export function chaveDoDesde(desde: Date): string {
	return desde.toISOString()
}

@injectable()
export class DrizzleCandidatos extends Candidatos {
	/** shortcut: lê todo lead sem cliente uma vez por dia, com três subconsultas por linha; com milhares de leads, um índice ou uma coluna do último contato. */
	async leadsSemContato(limite: Date, agora: Date): Promise<string[]> {
		const { rows } = await db.execute<{ id: string }>(sql`
			select l.id from lead l
			where l.cliente_id is null
				and not exists (
					select 1 from envio_de_lead e
					where e.lead_id = l.id and e.aceita_em is null and e.recusada_em is null
						and e.expira_em > ${agora.toISOString()}
				)
				and not exists (
					select 1 from pedido_titular p
					where p.lead_id = l.id and p.estado not in ('RESPONDIDO', 'RECUSADO')
				)
				and ${ultimoContatoDoLead(sql`l.id`, sql`l.created_at`)} < ${limite.toISOString()}
			order by l.created_at, l.id
		`)
		return rows.map(linha => linha.id)
	}

	async processosParados(limite: Date): Promise<ProcessoParado[]> {
		const { rows } = await db.execute<{ processo_id: string; cliente_id: string; desde: string }>(sql`
			select p.id as processo_id, n.cliente_id,
				greatest(p.criado_em, p.atualizado_em, max(e.em)) as desde
			from processo_caixa p
			join negociacao n on n.id = p.negociacao_id
			left join evento_auditoria e
				on e.entidade = 'processo_caixa' and e.entidade_id = p.id and e.autor_tipo <> 'SISTEMA'
			where p.encerrado_em is null
			group by p.id, n.cliente_id
			having greatest(p.criado_em, p.atualizado_em, max(e.em)) < ${limite.toISOString()}
		`)
		const candidatos = rows.map(linha => ({
			processoId: linha.processo_id,
			clienteId: linha.cliente_id,
			desde: new Date(linha.desde),
		}))
		const sinalizados = await this.sinalizados(
			'sinalizar_processo_parado',
			candidatos.map(c => c.processoId),
		)
		return candidatos.filter(c => !sinalizados.has(`${c.processoId}|${chaveDoDesde(c.desde)}`))
	}

	async clientesSemContato(limite: Date): Promise<ClienteSemContato[]> {
		const { rows } = await db.execute<{ cliente_id: string; desde: string }>(sql`
			select c.id as cliente_id, greatest(c.created_at, max(e.em)) as desde
			from cliente c
			left join evento_auditoria e on e.cliente_id = c.id and e.autor_tipo = 'USUARIO'
			where c.corretor_id is not null
				and (
					exists (
						select 1 from interesse i
						where i.cliente_id = c.id and i.estado not in ('CONVERTIDO', 'NAO_SELECIONADO')
					)
					or exists (
						select 1 from negociacao n
						where n.cliente_id = c.id and n.etapa not in (${ENCERRADAS})
					)
				)
				-- o cliente em follow-up (task 71) espera a data dele: o crédito recusado deixa a negociação
				-- viva, e o sinal de "sem contato" cobraria o contato que o follow-up adiou para 30 dias
				and not exists (
					select 1 from follow_up f where f.cliente_id = c.id and f.estado = 'ATIVO' and not ${RETOMADO}
				)
			group by c.id
			having greatest(c.created_at, max(e.em)) < ${limite.toISOString()}
		`)
		const candidatos = rows.map(linha => ({ clienteId: linha.cliente_id, desde: new Date(linha.desde) }))
		const sinalizados = await this.sinalizados(
			'sinalizar_cliente_sem_contato',
			candidatos.map(c => c.clienteId),
		)
		return candidatos.filter(c => !sinalizados.has(`${c.clienteId}|${chaveDoDesde(c.desde)}`))
	}

	/**
	 * Não há exclusão de "já tratado" aqui, ao contrário dos dois sinais acima: recolher tira a
	 * linha de `ENVIANDO`, então ela deixa de ser candidata por construção.
	 */
	async copiasVencidas(agora: Date): Promise<string[]> {
		const { rows } = await db.execute<{ id: string }>(sql`
			select id from pedido_titular
			where copia_expira_em is not null and copia_expira_em <= ${agora.toISOString()}
			order by copia_expira_em asc
		`)
		return rows.map(linha => linha.id)
	}

	async anexosAbandonados(limite: Date): Promise<AnexoAbandonado[]> {
		const { rows } = await db.execute<{ id: string; cliente_id: string; enviado_em: string }>(sql`
			select id, cliente_id, enviado_em
			from documento
			where situacao = 'ENVIANDO' and enviado_em < ${limite.toISOString()}
			order by enviado_em asc
		`)
		return rows.map(linha => ({
			documentoId: linha.id,
			clienteId: linha.cliente_id,
			enviadoEm: new Date(linha.enviado_em),
		}))
	}

	/**
	 * O cliente vem da visita, não do interesse: a visita copia `cliente_id` no nascimento, e é
	 * dela que o aviso fala. Ordena pelo vencimento para o mais atrasado sair primeiro.
	 *
	 * Sem exclusão de "já tratado": o consumidor move para `ENVIADO`, então a linha deixa de ser
	 * candidata por construção — o mesmo desenho do anexo abandonado.
	 *
	 * **Visita encerrada não gera aviso comum.** `RegistrarDesfecho` não toca na fila de propósito,
	 * então uma visita `REALIZADA` ou `NAO_COMPARECEU` pode ter lembrete pendente — e depois de uma
	 * falha de envio ou de uma rodada atrasada ele diria ao cliente que a visita ainda vai
	 * acontecer. O `AVISO_CANCELAMENTO` é a exceção: ele existe justamente para a visita
	 * `CANCELADA`, e precisa sair.
	 */
	async lembretesDevidos(agora: Date, limiteDaReivindicacao: Date): Promise<LembreteDevido[]> {
		const { rows } = await db.execute<{
			id: string
			visita_id: string
			cliente_id: string
			tipo: string
			enviar_em: string
			inicio_em: string
			motivo_encerramento: string | null
		}>(sql`
			select l.id, l.visita_id, v.cliente_id, l.tipo::text as tipo, l.enviar_em, v.inicio_em,
				v.motivo_encerramento
			from visita_lembrete l
			join visita v on v.id = l.visita_id
			where (
					l.estado = 'PENDENTE'
					or (l.estado = 'ENVIANDO' and l.reivindicado_em < ${limiteDaReivindicacao.toISOString()})
				)
				and (
					v.estado = 'AGENDADA'
					or (v.estado = 'CANCELADA' and l.tipo = 'AVISO_CANCELAMENTO')
				)
				and l.enviar_em <= ${agora.toISOString()}
			order by l.enviar_em asc
		`)
		return rows.map(linha => ({
			lembreteId: linha.id,
			visitaId: linha.visita_id,
			clienteId: linha.cliente_id,
			tipo: linha.tipo,
			enviarEm: new Date(linha.enviar_em),
			inicioEm: new Date(linha.inicio_em),
			motivo: linha.motivo_encerramento,
		}))
	}

	async followUpsDoDia(hoje: string): Promise<string[]> {
		const { rows } = await db.execute<{ id: string }>(sql`
			select f.id from follow_up f
			where f.estado = 'ATIVO'
				and f.proximo_contato_em <= ${hoje}::date
				and f.avisado_para is distinct from f.proximo_contato_em
				and not ${RETOMADO}
			order by f.proximo_contato_em asc, f.id asc
		`)
		return rows.map(linha => linha.id)
	}

	/** As paradas já sinalizadas, como `entidadeId|desde`. */
	private async sinalizados(acao: string, entidadeIds: string[]): Promise<Set<string>> {
		if (entidadeIds.length === 0) return new Set()
		const linhas = await db
			.select({ entidadeId: eventoAuditoria.entidadeId, dados: eventoAuditoria.dados })
			.from(eventoAuditoria)
			.where(and(eq(eventoAuditoria.acao, acao), inArray(eventoAuditoria.entidadeId, entidadeIds)))
		return new Set(linhas.map(linha => `${linha.entidadeId}|${String(linha.dados.desde)}`))
	}

	// shortcut: lê a tabela inteira uma vez por dia, porque `mensagem.em` não tem índice. Índice (e migration) quando pesar.
	async conversasComMensagemAntesDe(limite: Date): Promise<string[]> {
		const linhas = await db
			.selectDistinct({ id: mensagem.conversaId })
			.from(mensagem)
			.where(lt(mensagem.em, limite))
		return linhas.map(linha => linha.id)
	}
}
