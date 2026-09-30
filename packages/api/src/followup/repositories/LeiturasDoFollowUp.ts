import type { MotivoDoFollowUp } from '@followup/enums'
import { db } from '@shared/db/drizzle'
import { sql } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { DONO_DO_FOLLOW_UP, RETOMADO } from './regras'

/** Quantas linhas a lista traz; a mais atrasada vem primeiro, então nenhuma vencida fica atrás do corte. */
export const LINHAS_DA_LISTA = 100

export interface FollowUpListado {
	id: string
	clienteId: string
	cliente: string | null
	telefone: string | null
	motivo: MotivoDoFollowUp
	/** A condição do crédito condicionado, do processo; null nos outros motivos. */
	condicao: string | null
	proximoContatoEm: string
	contatos: number
	ultimoContatoEm: Date | null
	corretor: { id: string; nome: string } | null
	/** O responsável pelo cliente (`cliente.corretor_id`): a B16 só abre para ele. */
	responsavelId: string | null
}

export interface ListaDeFollowUps {
	itens: FollowUpListado[]
	contagem: { total: number; hoje: number; atrasados: number }
}

/**
 * As leituras do follow-up (task 71): consultas sobre outras tabelas (lead, cliente, usuário, processo),
 * Drizzle nos três modos, como as do Hub.
 */
export abstract class LeiturasDoFollowUp {
	/**
	 * Os follow-ups vivos — ativos e não retomados —, do corretor pedido (`donoId`) ou de todos (o
	 * Gerente). A contagem é da mesma consulta, antes do corte: conta o que a lista mostraria sem ele.
	 */
	abstract listar(filtro: { donoId: string | null }, hoje: string): Promise<ListaDeFollowUps>
}

@injectable()
export class DrizzleLeiturasDoFollowUp extends LeiturasDoFollowUp {
	async listar(filtro: { donoId: string | null }, hoje: string): Promise<ListaDeFollowUps> {
		const { rows } = await db.execute<{
			id: string
			cliente_id: string
			cliente: string | null
			telefone: string | null
			motivo: MotivoDoFollowUp
			condicao: string | null
			proximo_contato_em: string
			contatos: number
			ultimo_contato_em: string | null
			dono_id: string | null
			dono_nome: string | null
			responsavel_id: string | null
			total: number
			hoje: number
			atrasados: number
		}>(sql`
			with vivos as (
				select f.*, ${DONO_DO_FOLLOW_UP} as dono_id
				from follow_up f
				where f.estado = 'ATIVO' and not ${RETOMADO}
			)
			select v.id, v.cliente_id, c.nome as cliente, c.telefone, v.motivo::text as motivo,
				case when v.motivo = 'CREDITO_CONDICIONADO' then p.credito_condicao end as condicao,
				v.proximo_contato_em::text as proximo_contato_em, v.contatos, v.ultimo_contato_em,
				v.dono_id, u.nome as dono_nome, c.corretor_id as responsavel_id,
				count(*) over () as total,
				count(*) filter (where v.proximo_contato_em = ${hoje}::date) over () as hoje,
				count(*) filter (where v.proximo_contato_em < ${hoje}::date) over () as atrasados
			from vivos v
				join cliente c on c.id = v.cliente_id
				left join usuario u on u.id = v.dono_id
				left join processo_caixa p on p.id = v.processo_id
			where ${filtro.donoId}::uuid is null or v.dono_id = ${filtro.donoId}::uuid
			order by v.proximo_contato_em asc, c.nome asc, v.id asc
			limit ${LINHAS_DA_LISTA}
		`)
		const [primeira] = rows
		return {
			itens: rows.map(linha => ({
				id: linha.id,
				clienteId: linha.cliente_id,
				cliente: linha.cliente,
				telefone: linha.telefone,
				motivo: linha.motivo,
				condicao: linha.condicao,
				proximoContatoEm: linha.proximo_contato_em,
				contatos: Number(linha.contatos),
				ultimoContatoEm: linha.ultimo_contato_em ? new Date(linha.ultimo_contato_em) : null,
				corretor: linha.dono_id ? { id: linha.dono_id, nome: linha.dono_nome ?? '' } : null,
				responsavelId: linha.responsavel_id,
			})),
			contagem: {
				total: Number(primeira?.total ?? 0),
				hoje: Number(primeira?.hoje ?? 0),
				atrasados: Number(primeira?.atrasados ?? 0),
			},
		}
	}
}
