import { existsSync } from 'node:fs'
import { Pool } from 'pg'
import { assertProductionDatabase, assertVerifiedTls } from '../release/guard'
import { type ContaLida, contasAManter, mascarar, planejarReset, type TabelaLida } from './plano'

/**
 * O reset de produção antes da operação real (23/10): apaga os dados de teste e deixa a equipe criar as contas de
 * novo pelo convite. **Decisão do Gabriel, rodado por ele ou com o ok dele**; o passo a passo, com o backup antes e
 * o storage depois, está em `docs/reset-de-producao.md`.
 *
 * O que faz, numa transação só:
 * 1. `TRUNCATE` de toda tabela do schema `public` menos `usuario`, `regra_operacional` e, por padrão, os imóveis
 *    (`empreendimento`, `unidade`). **Sem `CASCADE`**: se uma tabela mantida apontar para uma apagada, o Postgres
 *    recusa, em vez de levar junto o que era para ficar. O `TRUNCATE` não dispara os triggers de append-only da
 *    auditoria (eles são de `UPDATE`/`DELETE` por linha).
 * 2. Com os imóveis mantidos, toda unidade volta a `DISPONIVEL`: a negociação que a reservava foi embora.
 * 3. `DELETE` em `auth.users` de quem não fica (as contas da equipe que vão ser recriadas e as 171 sobras sem
 *    `usuario`, de 23/10): o `usuario` cai pelo `ON DELETE CASCADE` da migration 0003.
 *
 * O storage (`documentos`, `downloads`) não é banco: vai pela CLI do Supabase, no roteiro.
 *
 * Rode de dentro de `packages/api`. Ensaio (padrão): só mostra o plano e sai.
 *
 *   RESET_DATABASE_URL='postgresql://…:5432/postgres?sslmode=verify-full&sslrootcert=/tmp/supabase-ca.crt' \
 *   bun scripts/reset-producao/reset-producao.ts
 *
 * De verdade: `DRY_RUN=false CONFIRMO_RESET=<ref do projeto>`. Opções: `MANTER_EMAILS=a@dw.com,b@dw.com` (sem ela,
 * ficam os gerentes ativos, que são quem convida) e `MANTER_IMOVEIS=false` (o padrão mantém).
 */

const REF_DO_PROJETO = 'bdvpuehruuycahqejnps'

function urlDeProducao(): string {
	const url = process.env.RESET_DATABASE_URL
	try {
		return assertVerifiedTls(assertProductionDatabase(url), existsSync)
	} catch (erro) {
		throw new Error(
			String(erro instanceof Error ? erro.message : erro).replaceAll(
				'RELEASE_DATABASE_URL',
				'RESET_DATABASE_URL',
			),
		)
	}
}

const dryRun = process.env.DRY_RUN !== 'false'
const manterImoveis = process.env.MANTER_IMOVEIS !== 'false'
const emails = (process.env.MANTER_EMAILS ?? '').split(',').filter(e => e.trim() !== '')

const pool = new Pool({ connectionString: urlDeProducao(), max: 1 })
pool.on('error', () => {})
const log = (linha: string) => console.log(linha)

try {
	const tabelas = (
		await pool.query<{ nome: string; linhas: string }>(
			`select c.relname as nome, c.reltuples::bigint as linhas
			 from pg_class c join pg_namespace n on n.oid = c.relnamespace
			 where n.nspname = 'public' and c.relkind = 'r' order by 1`,
		)
	).rows.map((t): TabelaLida => ({ nome: t.nome, linhas: Math.max(0, Number(t.linhas)) }))
	const plano = planejarReset(tabelas, { manterImoveis })

	const equipe = (
		await pool.query<ContaLida>('select id, email, papel, ativo from usuario order by papel, email')
	).rows
	const ficam = contasAManter(equipe, emails)
	const saem = equipe.filter(c => !ficam.some(f => f.id === c.id))
	const { sobras } = (
		await pool.query<{ sobras: string }>(
			'select count(*)::text as sobras from auth.users a where not exists (select 1 from usuario u where u.id = a.id)',
		)
	).rows[0] ?? { sobras: '0' }
	const unidadesPresas = manterImoveis
		? Number(
				(
					await pool.query<{ n: string }>(
						"select count(*)::text as n from unidade where estado <> 'DISPONIVEL'",
					)
				).rows[0]?.n ?? 0,
			)
		: 0

	log(
		`${dryRun ? 'ENSAIO' : 'RESET DE VERDADE'} em ${new URL(pool.options.connectionString as string).hostname}`,
	)
	log(
		`  truncar (${plano.truncadas.length} tabelas, ~${plano.linhasApagadas} linhas): ${plano.truncadas.join(', ')}`,
	)
	log(`  manter: ${plano.mantidas.join(', ')}`)
	if (manterImoveis) log(`  unidades que voltam a DISPONIVEL: ${unidadesPresas}`)
	log(
		`  contas que ficam (${ficam.length}): ${ficam.map(c => `${c.papel} ${mascarar(c.email)}`).join(', ') || 'NENHUMA'}`,
	)
	log(
		`  contas que saem (${saem.length}): ${saem.map(c => `${c.papel} ${mascarar(c.email)}`).join(', ') || 'nenhuma'}`,
	)
	log(`  sobras em auth.users sem usuario, apagadas junto: ${sobras}`)

	if (ficam.length === 0)
		throw new Error('nenhuma conta ficaria: sem gerente ninguém convida a equipe de volta')
	if (dryRun) {
		log('ensaio: nada foi alterado. Para rodar: DRY_RUN=false CONFIRMO_RESET=<ref do projeto>')
		process.exit(0)
	}
	if (process.env.CONFIRMO_RESET !== REF_DO_PROJETO) {
		throw new Error(`CONFIRMO_RESET precisa ser o ref do projeto (${REF_DO_PROJETO}) para apagar de verdade`)
	}

	const cliente = await pool.connect()
	cliente.on('error', () => {})
	try {
		await cliente.query('begin')
		await cliente.query('set local lock_timeout = 10000')
		await cliente.query('set local statement_timeout = 120000')
		await cliente.query(`truncate table ${plano.truncadas.map(t => `"${t}"`).join(', ')}`)
		if (manterImoveis)
			await cliente.query("update unidade set estado = 'DISPONIVEL' where estado <> 'DISPONIVEL'")
		const apagados = await cliente.query('delete from auth.users where id <> all($1::uuid[])', [
			ficam.map(c => c.id),
		])
		const restantes = (await cliente.query<{ n: string }>('select count(*)::text as n from usuario')).rows[0]
			?.n
		if (Number(restantes) !== ficam.length) {
			throw new Error(
				`esperava ${ficam.length} contas em usuario depois da limpeza e achei ${restantes}: desfazendo`,
			)
		}
		await cliente.query('commit')
		log(
			`feito: ${plano.truncadas.length} tabelas truncadas, ${apagados.rowCount} contas do Auth apagadas, ${restantes} contas da equipe mantidas`,
		)
	} catch (erro) {
		await cliente.query('rollback').catch(() => {})
		throw erro
	} finally {
		cliente.release()
	}
} finally {
	await pool.end()
}
