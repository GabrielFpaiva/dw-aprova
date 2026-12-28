import { ENVIADO_PELA_DISTRIBUICAO } from '@hub/repositories/envioDoLead'
import { db } from '@shared/db/drizzle'
import type { Transaction } from '@shared/types/UnitOfWork'
import { type SQL, sql } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'

/** Quem pergunta: a gerente lê todo lead; o corretor, só o da carteira dele (o responsável). */
export type AlcanceDoLeadAberto = { tipo: 'TODOS' } | { tipo: 'CARTEIRA'; corretorId: string }

/** Os passos do caminho do lead que a folha mostra, na ordem do tempo. */
export type PassoDoCaminho = 'CHEGOU' | 'DUDA_ENTREGOU' | 'TRIAGEM' | 'ENVIO' | 'ACEITE' | 'VISITA'

export interface PassoLido {
	passo: PassoDoCaminho
	em: Date
	/** O nome de quem fez, copiado no evento (sobrevive à saída da pessoa); nulo quando foi a própria pessoa ou o sistema. */
	autor: string | null
	/** No envio e no aceite: o corretor que recebeu. */
	corretor?: string
	/** Na triagem: o resultado (`NOME_LIMPO`, …). */
	triagem?: string
	/** Na visita: quando ela foi marcada para acontecer. */
	visitaEm?: Date
}

export interface MensagemLida {
	autor: 'PESSOA' | 'BOT' | 'EQUIPE'
	texto: string
	em: Date
}

export interface ConversaLida {
	canal: string
	mensagens: MensagemLida[]
}

export interface LeadAbertoLido {
	id: string
	/** O cliente do lead (nulo no da captura), para o evento da leitura na trilha. Fica fora da saída da API. */
	clienteId: string | null
	/** Quando o lead nasceu; o mês dele é o do custo da campanha. Também fica fora da saída. */
	chegouEm: Date
	nome: string | null
	estado: string
	responsavel: { id: string; nome: string } | null
	origem: {
		canal: string | null
		/** O anúncio gravado no lead (id e título, como a Duda os grava). */
		anuncio: string | null
		campanha: string | null
		link: string | null
		corretorDoLink: { id: string; nome: string } | null
	}
	/** O que a Duda apurou, da conversa mais recente; nulo no lead sem conversa. */
	apurado: {
		rendaFamiliarCentavos: number | null
		carteiraAssinada: boolean | null
		fgts: boolean | null
		restricaoNoNome: boolean | null
		procura: string | null
	} | null
	caminho: PassoLido[]
	conversas: ConversaLida[]
}

const data = (valor: string | Date | null): Date | null => (valor === null ? null : new Date(valor))

/** O alcance como condição sobre `l` (lead) e `c` (cliente): a mesma régua da carteira do `DrizzleLeadRepository`. */
function noAlcance(alcance: AlcanceDoLeadAberto): SQL {
	if (alcance.tipo === 'TODOS') return sql`true`
	return sql`(c.corretor_id = ${alcance.corretorId} or (l.cliente_id is null and l.responsavel_id = ${alcance.corretorId}))`
}

/**
 * A folha do lead aberto (130.3, só a leitura): de onde veio, o que a Duda apurou, o caminho com hora e autor de cada
 * passo, e a conversa com a Duda para ler. Só Drizzle: é leitura de várias tabelas, como as do Hub.
 *
 * A conversa pode ter perdido mensagens pela guarda de 12 meses (D-9): vem com o que sobrou. Sem nenhuma, a conversa
 * inteira já saiu (D-32), e o lead responde sem ela.
 */
@injectable()
export class LeituraDoLeadAberto {
	async ler(leadId: string, alcance: AlcanceDoLeadAberto, tx?: Transaction): Promise<LeadAbertoLido | null> {
		const conn = tx ?? db
		const { rows } = await conn.execute<{
			id: string
			cliente_id: string | null
			nome: string | null
			estado: string
			criado_em: string | Date
			origem: string | null
			anuncio: string | null
			campanha: string | null
			link: string | null
			do_link_id: string | null
			do_link_nome: string | null
			responsavel_id: string | null
			responsavel_nome: string | null
			triada_em: string | Date | null
			triagem: string | null
			triada_por_nome: string | null
		}>(sql`
			select l.id, l.cliente_id, coalesce(c.nome, l.nome) as nome, l.estado, l.created_at as criado_em,
				l.origem, l.anuncio, l.campanha, l.link,
				o.id as do_link_id, o.nome as do_link_nome,
				r.id as responsavel_id, r.nome as responsavel_nome,
				l.triada_em, l.triagem, t.nome as triada_por_nome
			from lead l
				left join cliente c on c.id = l.cliente_id
				left join usuario o on o.id = l.corretor_origem_id
				left join usuario r on r.id = coalesce(c.corretor_id, l.responsavel_id)
				left join usuario t on t.id = l.triada_por
			where l.id = ${leadId} and ${noAlcance(alcance)}
		`)
		const lead = rows[0]
		if (!lead) return null

		const conversas = (
			await conn.execute<{
				id: string
				canal: string
				criada_em: string | Date
				renda_centavos: number | null
				carteira_assinada: boolean | null
				fgts: boolean | null
				restricao_no_nome: boolean | null
				interesse: string | null
			}>(sql`
				select id, canal, created_at as criada_em, renda_centavos, carteira_assinada, fgts, restricao_no_nome, interesse
				from conversa where lead_id = ${leadId}
				order by created_at, id
			`)
		).rows

		const mensagens = conversas.length
			? (
					await conn.execute<{
						conversa_id: string
						autor: MensagemLida['autor']
						texto: string
						em: string | Date
					}>(sql`
						select conversa_id, autor, texto, em from mensagem
						where conversa_id in (${sql.join(
							conversas.map(c => sql`${c.id}`),
							sql`, `,
						)})
						order by ordem
					`)
				).rows
			: []

		const caminho = await this.caminho(lead, conversas, conn)
		const recente = conversas.at(-1)

		return {
			id: lead.id,
			clienteId: lead.cliente_id,
			chegouEm: new Date(lead.criado_em),
			nome: lead.nome,
			estado: lead.estado,
			responsavel:
				lead.responsavel_id && lead.responsavel_nome
					? { id: lead.responsavel_id, nome: lead.responsavel_nome }
					: null,
			origem: {
				canal: lead.origem,
				anuncio: lead.anuncio,
				campanha: lead.campanha,
				link: lead.link,
				corretorDoLink:
					lead.do_link_id && lead.do_link_nome ? { id: lead.do_link_id, nome: lead.do_link_nome } : null,
			},
			apurado: recente
				? {
						rendaFamiliarCentavos: recente.renda_centavos,
						carteiraAssinada: recente.carteira_assinada,
						fgts: recente.fgts,
						restricaoNoNome: recente.restricao_no_nome,
						procura: recente.interesse,
					}
				: null,
			caminho,
			conversas: conversas.map(c => ({
				canal: c.canal,
				mensagens: mensagens
					.filter(m => m.conversa_id === c.id)
					.map(m => ({ autor: m.autor, texto: m.texto, em: new Date(m.em) })),
			})),
		}
	}

	/**
	 * O caminho: os eventos da auditoria (o autor é a cópia do nome no evento) e as datas que as linhas guardam (o envio,
	 * o aceite). A triagem sem evento (de antes da auditoria) sai da linha do lead.
	 */
	private async caminho(
		lead: {
			id: string
			cliente_id: string | null
			criado_em: string | Date
			triada_em: string | Date | null
			triagem: string | null
			triada_por_nome: string | null
		},
		conversas: { id: string; criada_em: string | Date }[],
		conn: Transaction | typeof db,
	): Promise<PassoLido[]> {
		const passos: PassoLido[] = []

		const [criacao] = (
			await conn.execute<{ autor_nome: string | null; autor_tipo: string; em: string | Date }>(sql`
				select autor_nome, autor_tipo, em from evento_auditoria
				where entidade = 'lead' and entidade_id = ${lead.id}
					and acao in ('capturar_lead', 'cadastrar_lead_pelo_hub', 'abrir_lead')
				order by em limit 1
			`)
		).rows
		const primeiraConversa = conversas[0] ? new Date(conversas[0].criada_em) : null
		const criadoEm = new Date(lead.criado_em)
		passos.push({
			passo: 'CHEGOU',
			// a pessoa que veio pela Duda chegou quando começou a conversa, antes de o lead nascer
			em: primeiraConversa && primeiraConversa < criadoEm ? primeiraConversa : criadoEm,
			autor: criacao?.autor_tipo === 'USUARIO' ? criacao.autor_nome : null,
		})

		if (conversas.length) {
			const entregas = await conn.execute<{ em: string | Date }>(sql`
				select em from evento_auditoria
				where entidade = 'conversa' and acao = 'entregar_lead'
					and entidade_id in (${sql.join(
						conversas.map(c => sql`${c.id}`),
						sql`, `,
					)})
				order by em
			`)
			for (const e of entregas.rows)
				passos.push({ passo: 'DUDA_ENTREGOU', em: new Date(e.em), autor: 'Duda' })
		}

		const triagens = await conn.execute<{
			em: string | Date
			autor_nome: string | null
			triagem: string | null
		}>(sql`
			select em, autor_nome, dados ->> 'triagem' as triagem from evento_auditoria
			where entidade = 'lead' and entidade_id = ${lead.id} and acao = 'triar_lead'
			order by em
		`)
		for (const t of triagens.rows) {
			passos.push({
				passo: 'TRIAGEM',
				em: new Date(t.em),
				autor: t.autor_nome,
				...(t.triagem ? { triagem: t.triagem } : {}),
			})
		}
		const triadaEm = data(lead.triada_em)
		if (triagens.rows.length === 0 && triadaEm) {
			passos.push({
				passo: 'TRIAGEM',
				em: triadaEm,
				autor: lead.triada_por_nome,
				...(lead.triagem ? { triagem: lead.triagem } : {}),
			})
		}

		const envios = await conn.execute<{
			enviada_em: string | Date
			aceita_em: string | Date | null
			por_nome: string | null
			automatico: boolean
			corretor_nome: string
		}>(sql`
			select e.enviada_em, e.aceita_em, p.nome as por_nome, e.enviado_por is null as automatico,
				d.nome as corretor_nome
			from envio_de_lead e
				join usuario d on d.id = e.corretor_id
				left join usuario p on p.id = e.enviado_por
			where e.lead_id = ${lead.id}
			order by e.ordem
		`)
		for (const e of envios.rows) {
			passos.push({
				passo: 'ENVIO',
				em: new Date(e.enviada_em),
				// o envio da distribuição automática (21/12) não tem pessoa por trás (`enviado_por` nulo)
				autor: e.automatico ? ENVIADO_PELA_DISTRIBUICAO : e.por_nome,
				corretor: e.corretor_nome,
			})
			const aceitaEm = data(e.aceita_em)
			if (aceitaEm)
				passos.push({ passo: 'ACEITE', em: aceitaEm, autor: e.corretor_nome, corretor: e.corretor_nome })
		}

		if (lead.cliente_id) {
			const visitas = await conn.execute<{
				criada_em: string | Date
				inicio_em: string | Date
				autor_nome: string | null
				corretor_nome: string | null
			}>(sql`
				select v.created_at as criada_em, v.inicio_em, ev.autor_nome, u.nome as corretor_nome
				from visita v
					left join usuario u on u.id = v.corretor_id
					left join lateral (
						select a.autor_nome from evento_auditoria a
						where a.entidade = 'visita' and a.entidade_id = v.id and a.acao = 'agendar_visita'
						order by a.em limit 1
					) ev on true
				where v.cliente_id = ${lead.cliente_id}
				order by v.created_at
			`)
			for (const v of visitas.rows) {
				passos.push({
					passo: 'VISITA',
					em: new Date(v.criada_em),
					autor: v.autor_nome ?? v.corretor_nome,
					visitaEm: new Date(v.inicio_em),
				})
			}
		}

		return passos.sort((a, b) => a.em.getTime() - b.em.getTime())
	}
}
