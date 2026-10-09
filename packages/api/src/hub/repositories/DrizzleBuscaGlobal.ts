import { mascararCpf } from '@hub/objects'
import { alvoDescrito } from '@shared/db/alvoNoSql'
import { db } from '@shared/db/drizzle'
import { ETAPAS_ENCERRADAS } from '@shared/db/drizzle/schema'
import { type SQL, sql } from 'drizzle-orm'
import type { BuscaGlobalLida, EtapaDaNegociacaoLida, GrupoDaBusca, RecorteDaBusca } from './LeiturasDoHub'

const ENCERRADAS = sql.raw(ETAPAS_ENCERRADAS.map(etapa => `'${etapa}'`).join(', '))

/** Menos que isso, os dígitos casariam com quase todo CPF da casa. */
export const DIGITOS_MINIMOS_DO_CPF = 3

/** `%` e `_` são letras, não curingas do `ilike`/`like`. */
const escapar = (valor: string) => valor.replace(/[\\%_]/g, c => `\\${c}`)

/**
 * O termo casa com o nome por trecho (sem diferença de maiúsculas) ou com os dígitos do CPF, a partir
 * de três. O mesmo critério da busca da B04 (`filtroDaBusca`, anexo B, item 33).
 */
function casaComOTermo(termo: string): { onde: SQL; comecaPor: SQL } {
	const digitos = termo.replace(/\D/g, '')
	const peloCpf =
		digitos.length >= DIGITOS_MINIMOS_DO_CPF ? sql`or c.cpf like ${`%${escapar(digitos)}%`}` : sql``
	return {
		onde: sql`(c.nome ilike ${`%${escapar(termo)}%`} ${peloCpf})`,
		comecaPor: sql`(c.nome ilike ${`${escapar(termo)}%`})`,
	}
}

/** Lê um a mais que o limite: é assim que o grupo sabe se ficou alguém de fora. */
function grupo<L, T>(linhas: L[], limite: number, paraItem: (linha: L) => T): GrupoDaBusca<T> {
	return { itens: linhas.slice(0, limite).map(paraItem), temMais: linhas.length > limite }
}

const vazio = { itens: [], temMais: false }

async function clientes(termo: string, recorte: RecorteDaBusca, limite: number) {
	const { onde, comecaPor } = casaComOTermo(termo)
	const { rows } = await db.execute<{
		id: string
		nome: string
		cpf: string
		unidade: string | null
		corretor: string | null
	}>(sql`
		select c.id, coalesce(c.nome, 'Cliente sem nome') as nome, c.cpf, cor.nome as corretor,
			(
				select ${alvoDescrito('e', 'u', 'n')}
				from negociacao n
				left join unidade u on u.id = n.unidade_id
				join empreendimento e on e.id = n.empreendimento_id
				where n.cliente_id = c.id and n.etapa <> 'CANCELADA'
					${recorte.papel === 'CORRETOR' ? sql`and n.corretor_id = ${recorte.id}` : sql``}
				order by n.created_at desc
				limit 1
			) as unidade
		from cliente c
		left join usuario cor on cor.id = c.corretor_id
		where ${onde}
			${recorte.papel === 'CORRETOR' ? sql`and c.corretor_id = ${recorte.id}` : sql``}
		order by ${comecaPor} desc, c.updated_at desc, c.id
		limit ${limite + 1}
	`)
	return grupo(rows, limite, l => ({ ...l, cpf: mascararCpf(l.cpf) }))
}

async function negociacoes(termo: string, recorte: RecorteDaBusca, limite: number) {
	const { onde, comecaPor } = casaComOTermo(termo)
	const { rows } = await db.execute<{
		id: string
		cliente_id: string
		cliente: string
		cpf: string
		unidade: string
		etapa: EtapaDaNegociacaoLida
		corretor: string
	}>(sql`
		select n.id, c.id as cliente_id, coalesce(c.nome, 'Cliente sem nome') as cliente, c.cpf,
			${alvoDescrito('e', 'u', 'n')} as unidade, n.etapa::text as etapa,
			cor.nome as corretor
		from negociacao n
		join cliente c on c.id = n.cliente_id
		left join unidade u on u.id = n.unidade_id
		join empreendimento e on e.id = n.empreendimento_id
		join usuario cor on cor.id = n.corretor_id
		where ${onde}
			${recorte.papel === 'CORRETOR' ? sql`and n.corretor_id = ${recorte.id}` : sql``}
		order by (n.etapa not in (${ENCERRADAS})) desc, ${comecaPor} desc, n.updated_at desc, n.id
		limit ${limite + 1}
	`)
	return grupo(rows, limite, ({ cliente_id, cpf, ...l }) => ({
		...l,
		clienteId: cliente_id,
		cpf: mascararCpf(cpf),
	}))
}

async function processos(termo: string, recorte: RecorteDaBusca, limite: number) {
	const { onde, comecaPor } = casaComOTermo(termo)
	const { rows } = await db.execute<{
		id: string
		negociacao_id: string
		cliente: string
		cpf: string
		unidade: string
		etapa: BuscaGlobalLida['processos']['itens'][number]['etapa']
	}>(sql`
		select p.id, n.id as negociacao_id, coalesce(c.nome, 'Cliente sem nome') as cliente, c.cpf,
			${alvoDescrito('e', 'u', 'n')} as unidade, p.etapa::text as etapa
		from processo_caixa p
		join negociacao n on n.id = p.negociacao_id
		join cliente c on c.id = n.cliente_id
		left join unidade u on u.id = n.unidade_id
		join empreendimento e on e.id = n.empreendimento_id
		where ${onde}
			${recorte.papel === 'CORRESPONDENTE' ? sql`and n.correspondente_id = ${recorte.id}` : sql``}
		order by (p.encerrado_em is null) desc, ${comecaPor} desc, p.atualizado_em desc, p.id
		limit ${limite + 1}
	`)
	return grupo(rows, limite, ({ negociacao_id, cpf, ...l }) => ({
		...l,
		negociacaoId: negociacao_id,
		cpf: mascararCpf(cpf),
	}))
}

/**
 * G01 · Busca global da navbar. Cada papel busca só no que as telas dele abrem: o corretor não tem
 * tela de processo (quem conduz o financiamento é o correspondente), e o correspondente não abre
 * cliente nem negociação (as rotas `/dwhub/clientes/:id` e `/dwhub/negociacoes/:id` são do Gerente e do
 * corretor). O recorte é o das leituras de detalhe: `cliente.corretor_id` e `negociacao.corretor_id`
 * para o corretor, `negociacao.correspondente_id` para o correspondente.
 */
export async function buscaGlobal(
	termo: string,
	recorte: RecorteDaBusca,
	limite: number,
): Promise<BuscaGlobalLida> {
	const [c, n, p] = await Promise.all([
		recorte.papel === 'CORRESPONDENTE' ? vazio : clientes(termo, recorte, limite),
		recorte.papel === 'CORRESPONDENTE' ? vazio : negociacoes(termo, recorte, limite),
		recorte.papel === 'CORRETOR' ? vazio : processos(termo, recorte, limite),
	])
	return { clientes: c, negociacoes: n, processos: p }
}
