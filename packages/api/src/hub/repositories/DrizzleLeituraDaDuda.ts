import type { ConversaDaDuda } from '@hub/objects'
import { db } from '@shared/db/drizzle'
import { sql } from 'drizzle-orm'

type Data = string | Date
const data = (valor: Data | null): Date | null => (valor === null ? null : new Date(valor))

/**
 * As conversas do Direct em que a Duda respondeu ao menos uma vez (task 130.5): a gravada em silêncio não conta. E as
 * que esperam a equipe, mesmo sem resposta: o envio que a Meta recusa apaga a mensagem, e o chamado fica (Codex na #448).
 *
 * A que abriu a rodada é a mais antiga da sequência de mensagens da pessoa sem fala da DW, até 1 h antes da resposta (a
 * `JANELA_DE_RETOMADA_MS`): quem escreveu dias antes, com a Duda desligada, não estica o tempo da primeira resposta. Se
 * passou disso, vale a última antes da resposta.
 *
 * shortcut: lê todas as conversas a cada leitura da esteira e da aba, rever com alguns milhares. A guarda apaga mensagens
 * de mais de 12 meses, então a conversa mais longa que isso passa a contar pela resposta mais antiga que sobrou.
 */
export async function conversasDaDuda(): Promise<ConversaDaDuda[]> {
	const { rows } = await db.execute<{
		id: string
		nome: string | null
		perfil_nome: string | null
		perfil_username: string | null
		estado: ConversaDaDuda['estado']
		tem_lead: boolean
		respostas: number
		tem_telefone: boolean
		anuncio: string | null
		chamou_em: Data | null
		respondeu_em: Data | null
		ultima_da_pessoa_em: Data
		chamado_em: Data | null
		chamado_motivo: string | null
	}>(sql`
		select v.id, v.nome, v.perfil_nome, v.perfil_username, v.estado, v.lead_id is not null as tem_lead,
			num_nonnulls(v.renda_centavos, v.fgts, v.carteira_assinada, v.restricao_no_nome, v.nome, v.telefone)::int as respostas,
			v.telefone is not null as tem_telefone,
			coalesce(v.anuncio_titulo, v.anuncio_id) as anuncio,
			coalesce(abriu.na_rodada, abriu.ultima) as chamou_em, b.em as respondeu_em,
			coalesce(p.em, b.em, v.chamado_em) as ultima_da_pessoa_em,
			v.chamado_em, v.chamado_motivo
		from conversa v
			left join lateral (
				select m.ordem, m.em from mensagem m
				where m.conversa_id = v.id and m.autor = 'BOT'
				order by m.ordem limit 1
			) b on true
			left join lateral (
				select min(m.em) filter (where m.em >= b.em - interval '1 hour') as na_rodada, max(m.em) as ultima
				from mensagem m
				where m.conversa_id = v.id and m.autor = 'PESSOA' and m.ordem < b.ordem
					and m.ordem > coalesce((
						select max(e.ordem) from mensagem e
						where e.conversa_id = v.id and e.autor = 'EQUIPE' and e.ordem < b.ordem
					), 0)
			) abriu on true
			left join lateral (
				select max(m.em) as em from mensagem m where m.conversa_id = v.id and m.autor = 'PESSOA'
			) p on true
		where v.canal = 'INSTAGRAM' and (b.ordem is not null or v.chamado_em is not null)
	`)
	return rows.map(l => ({
		id: l.id,
		nome: l.nome,
		perfilNome: l.perfil_nome,
		perfilUsername: l.perfil_username,
		estado: l.estado,
		temLead: l.tem_lead,
		respostas: l.respostas,
		temTelefone: l.tem_telefone,
		anuncio: l.anuncio,
		chamouEm: data(l.chamou_em),
		respondeuEm: data(l.respondeu_em),
		ultimaDaPessoaEm: new Date(l.ultima_da_pessoa_em),
		chamadoEm: data(l.chamado_em),
		chamadoMotivo: l.chamado_motivo,
	}))
}
