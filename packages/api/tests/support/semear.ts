import { randomUUID } from 'node:crypto'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { cliente, empreendimento, interesse, negociacao, unidade, usuario } from '@shared/db/drizzle/schema'
import { sql } from 'drizzle-orm'

export const CORRETOR_ID = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
export const OUTRO_CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
export const CORRESPONDENTE_ID = '4e8f1a53-7c2d-4b96-8a10-3f5e9c4d6b71'
export const ADMIN_ID = '2a6c9e14-8b3f-4d75-9e02-6c1a8f4d3b59'

export const CLIENTE_ID = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'

/**
 * As tabelas que o `reset()` trunca, na ordem das dependentes para as dependências. O
 * TRUNCATE é CASCADE, então a ordem não é obrigatória — está explícita para quem lê.
 *
 * As de `visita` e as de `documento` entram no topo: dependem de `interesse`, `negociacao`,
 * `cliente` e `usuario`.
 */
export const TABELAS = [
	'gasto_diario',
	'anuncio_da_meta',
	'campanha_de_anuncio',
	'leitura_da_meta',
	'chave_da_duda',
	'mensagem',
	'conversa',
	'follow_up',
	'pedido_eliminacao_do_app',
	'evento_pedido_titular',
	'pedido_titular',
	'notificacao',
	'preferencia_notificacao',
	'meta_de_venda',
	'regra_operacional',
	'evento_auditoria',
	'sessao_do_app',
	'envio_do_codigo',
	'desafio_de_identificacao',
	'dispositivo_da_equipe',
	'dispositivo',
	'visita_lembrete',
	'visita_historico',
	'visita',
	'evento_documento',
	'acesso_documento',
	'documento',
	'documento_personalizado',
	'solicitacao',
	'negociacao',
	'interesse',
	'redistribuicao',
	'acesso_negado',
	'convite',
	'distribuicao_do_lead',
	'distribuicao_de_leads',
	'envio_de_lead',
	'lead',
	'prova_de_vida',
	'jornada',
	'consulta_serasa',
	'cliente',
	'unidade',
	'empreendimento',
	'usuario',
]

/**
 * O `TRUNCATE ... CASCADE` que `TestBed.reset()` já fazia, extraído para ser chamado por um
 * teste de schema que não monta `TestBed` — os testes de constraint não resolvem repositório
 * nenhum, então não têm por que existir dentro de um container de DI.
 */
export async function truncar(tabelas: readonly string[]): Promise<void> {
	if (tabelas.length === 0) return
	/**
	 * Um comando só, não um por tabela: contra o Postgres de teste remoto (~100 ms por ida e
	 * volta) os 26 TRUNCATE separados custavam ~2,7 s a cada teste, e um só custa ~0,12 s
	 * (medido em 24/09/2026). O resultado é o mesmo: CASCADE sobre a lista inteira.
	 */
	const unicas = [...new Set(tabelas)]
	await db.execute(sql.raw(`TRUNCATE TABLE ${unicas.map(tabela => `"${tabela}"`).join(', ')} CASCADE`))
}

/**
 * `cliente.corretor_id` e `lead.liberado_por` têm FK para `usuario`, então todo teste que
 * grava carteira ou liberação precisa que esses dois existam de verdade.
 *
 * `usuario.id` por sua vez tem FK para `auth.users` (migration 0003) neste ambiente, que
 * roda o stack completo do Supabase. `auth.users` não está no `TABELAS` — não é truncada a
 * cada teste — então a linha em `auth.users` é semeada uma vez e ignorada nas chamadas
 * seguintes, enquanto `usuario` é recriada a cada `reset()`.
 */
export async function semearCorretores(): Promise<void> {
	await semearContasDeAcesso(CORRETOR_ID, OUTRO_CORRETOR)

	await db.insert(usuario).values([
		{
			id: CORRETOR_ID,
			nome: 'Corretor de Teste',
			email: 'corretor@dwimoveisjp.com.br',
			papel: Papel.CORRETOR,
		},
		{
			id: OUTRO_CORRETOR,
			nome: 'Outro Corretor',
			email: 'outro@dwimoveisjp.com.br',
			papel: Papel.CORRETOR,
		},
	])
}

/**
 * A carteira completa do Hub: dois corretores (já em `semearCorretores()`), um
 * correspondente e um gerente. Tasks depois desta precisam de alguém que revisa
 * e baixa documento (`CORRESPONDENTE`) e de alguém que concede acesso de volta
 * (`GERENTE`), e nenhum dos dois existia em `semear.ts`.
 *
 * Segue a mesma forma de `semearCorretores()` — inclusive o `on conflict do nothing` em
 * `auth.users`, que não é truncada entre testes.
 */
export async function semearEquipeCompleta(): Promise<void> {
	await semearContasDeAcesso(CORRETOR_ID, OUTRO_CORRETOR, CORRESPONDENTE_ID, ADMIN_ID)

	await db.insert(usuario).values([
		{
			id: CORRETOR_ID,
			nome: 'Corretor de Teste',
			email: 'corretor@dwimoveisjp.com.br',
			papel: Papel.CORRETOR,
		},
		{
			id: OUTRO_CORRETOR,
			nome: 'Outro Corretor',
			email: 'outro@dwimoveisjp.com.br',
			papel: Papel.CORRETOR,
		},
		{
			id: CORRESPONDENTE_ID,
			nome: 'Correspondente de Teste',
			email: 'correspondente@dwimoveisjp.com.br',
			papel: Papel.CORRESPONDENTE,
		},
		{
			id: ADMIN_ID,
			nome: 'Admin Geral de Teste',
			email: 'admin@dwimoveisjp.com.br',
			papel: Papel.GERENTE,
		},
	])
}

/**
 * Desde a migration 0007, `jornada.cliente_id` referencia `cliente`. Todo teste que grava
 * jornada precisa que a pessoa exista antes — não dá mais para inventar um uuid.
 */
export async function semearCliente(id = CLIENTE_ID, cpf = '52998224725'): Promise<string> {
	await db.insert(cliente).values({ id, cpf })
	return id
}

export const EMPREENDIMENTO_ID = '7c9e2f10-4b6d-4a83-9f21-5e8a3b7c1d20'

/**
 * Uma unidade `DISPONIVEL` num empreendimento publicado, que é o estado de onde toda
 * negociação parte. `bloco` e `numero` entram por parâmetro porque a tabela tem único
 * composto em `(empreendimento, bloco, numero)` — dois `semearUnidade()` iguais no mesmo
 * teste violariam ele antes de o teste chegar onde queria.
 */
export async function semearUnidade(
	id: string,
	{ bloco = 'A', numero = '101' }: { bloco?: string; numero?: string } = {},
): Promise<string> {
	await db
		.insert(empreendimento)
		.values({
			id: EMPREENDIMENTO_ID,
			nome: 'Parque das Flores',
			endereco: {
				logradouro: 'Rua das Flores',
				numero: '10',
				bairro: 'Centro',
				cidade: 'João Pessoa',
				uf: 'PB',
				cep: '58000-000',
			},
			descricao: 'Apartamentos do MCMV',
			caracteristicas: [],
			galeria: [],
			publicado: true,
		})
		.onConflictDoNothing()

	await db.insert(unidade).values({
		id,
		empreendimentoId: EMPREENDIMENTO_ID,
		bloco,
		numero,
		andar: 1,
		planta: '2Q',
		quartos: 2,
		metragem: '48.00',
		valor: '180000.00',
	})
	return id
}

export const NEGOCIACAO_ID = '8d4f2a61-3c7e-4b95-8a02-1e6d9f3c5b84'

/**
 * A negociação que os testes de `documento` precisam como relógio dos 30 dias — passa por
 * um `interesse` porque `negociacao.interesse_id` não é nulável, no mesmo molde de
 * `comercial.constraints.test.ts`. Usa sempre `CLIENTE_ID` e `CORRETOR_ID`, e sempre o mesmo
 * `NEGOCIACAO_ID`: quem chama já semeou cliente e unidade antes.
 */
export async function semearNegociacao(unidadeId: string): Promise<string> {
	const linhas = await db
		.insert(interesse)
		.values({ id: randomUUID(), clienteId: CLIENTE_ID, unidadeId, corretorId: CORRETOR_ID })
		.returning({ id: interesse.id })

	await db.insert(negociacao).values({
		id: NEGOCIACAO_ID,
		clienteId: CLIENTE_ID,
		unidadeId,
		corretorId: CORRETOR_ID,
		interesseId: linhas[0]?.id as string,
	})

	return NEGOCIACAO_ID
}

/**
 * A página que os testes usam quando o assunto não é paginação: grande o bastante para
 * caber tudo que a suíte insere, e explícita para o teste não depender do default do
 * schema — se o default mudar, os testes que só querem "a lista toda" não mudam junto.
 */
export const PAGINA_INTEIRA = { limite: 200, offset: 0 } as const

/**
 * `usuario.id` referencia `auth.users` (migration 0003). Todo teste que insere alguém na
 * equipe precisa da conta do outro lado — `auth.users` não está em `TABELAS`, então a linha
 * sobrevive ao `reset()` e o `on conflict` cobre a reinserção.
 */
export async function semearContaDeAcesso(id: string): Promise<string> {
	await semearContasDeAcesso(id)
	return id
}

let existeAuthUsers: boolean | undefined

/**
 * Fora do Supabase (o schema próprio num Postgres compartilhado, ver `tests/setup.ts`) não há
 * `auth.users` — e a migration 0003 só cria a FK quando ela existe. Sem a tabela não há FK para
 * satisfazer, e a conta do outro lado simplesmente não é semeada.
 */
export async function semearContasDeAcesso(...ids: string[]): Promise<void> {
	existeAuthUsers ??=
		(await db.execute(sql`select to_regclass('auth.users') is not null as existe`)).rows[0]?.existe === true
	if (!existeAuthUsers) return
	for (const id of ids) {
		await db.execute(sql`insert into auth.users (id) values (${id}) on conflict (id) do nothing`)
	}
}
