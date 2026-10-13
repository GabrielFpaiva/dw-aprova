/**
 * Semente do percurso da reunião (spec `2026-09-29-supertask-reuniao-corretor-correspondente.md`,
 * seção 1 e agente A1): o ponto de partida do E2E `packages/site/e2e/percurso-da-reuniao.spec.ts`.
 *
 * Deixa no banco **só** o que existe antes da reunião começar — o resto o E2E faz pelas telas:
 * - um corretor, um correspondente disponível (o único, para a sinalização do passo 6 escolher ele)
 *   e um dono, com as contas de `percurso/contas.ts`;
 * - um empreendimento publicado com uma unidade disponível.
 *
 * **Apaga antes de semear.** O percurso cadastra um cliente com CPF fixo e ocupa a unidade; para
 * rodar de novo, o banco volta ao ponto de partida (`TRUNCATE ... CASCADE` nas tabelas da bateria
 * da API, `tests/support/semear.ts`). Por isso a trava: só roda contra `DATABASE_URL` local — o
 * `.env` da raiz aponta para o remoto, e este script não lê `.env` nenhum.
 *
 * No molde de `seed-demo-correspondente.ts`, com duas diferenças que vêm do ambiente: não há
 * Supabase Auth para criar a conta (o Supabase de mentira de `percurso/supabase-local.ts` deixa
 * entrar quem está ativo na tabela `usuario`), e o estoque entra direto no banco, como nos testes,
 * porque cadastrá-lo não é passo do percurso.
 *
 * Uso, de dentro de `packages/api`:
 *   DATABASE_URL='postgres://postgres:postgres@127.0.0.1:5437/dw_a1' bun scripts/seed-percurso.ts
 */
import 'reflect-metadata'
import { exigirBancoLocal } from './percurso/bancoLocal'
import { CORRESPONDENTE, CORRETOR, EMPREENDIMENTO, GERENTE, UNIDADE } from './percurso/contas'

exigirBancoLocal()

const { db } = await import('@shared/db/drizzle')
const { pool } = await import('@shared/db/drizzle/client')
const { empreendimento, unidade, usuario } = await import('@shared/db/drizzle/schema')
const { Papel } = await import('@shared/auth')
const { TABELAS, semearContaDeAcesso, truncar } = await import('../tests/support/semear')

const EMPREENDIMENTO_ID = '8d4a3f6b-5e7c-4b9d-9e2f-3a4b5c6d7e8f'
const UNIDADE_ID = '9e5b4a7c-6f8d-4c0e-8f3a-4b5c6d7e8f9a'

await truncar(TABELAS)

// No Supabase local da 5437, `usuario.id` tem FK para `auth.users` (migration 0003): a conta do outro lado
// vem antes. Num Postgres puro, sem `auth.users`, não há FK e nada é semeado ali.
for (const conta of [CORRETOR, CORRESPONDENTE, GERENTE]) await semearContaDeAcesso(conta.id)

await db.insert(usuario).values([
	{ ...CORRETOR, papel: Papel.CORRETOR },
	{ ...CORRESPONDENTE, papel: Papel.CORRESPONDENTE, disponivel: true },
	{ ...GERENTE, papel: Papel.GERENTE },
])

await db.insert(empreendimento).values({
	id: EMPREENDIMENTO_ID,
	nome: EMPREENDIMENTO,
	endereco: {
		logradouro: 'Rua Deputado José Sinval',
		numero: '450',
		bairro: 'Bancários',
		cidade: 'João Pessoa',
		uf: 'PB',
		cep: '58051-900',
	},
	descricao: 'Empreendimento do percurso da reunião.',
	caracteristicas: ['Piscina', 'Portaria 24h'],
	galeria: [],
	publicado: true,
	// Task 93: sem unidade, o valor do prédio é o da venda. Bate com o "Valor de Compra e Venda" do PDF
	// sintético da simulação (e2e/fixtures), como o da unidade abaixo, que ficou só para o dado de antes.
	valor: '180000.00',
})

// O valor bate com o "Valor de Compra e Venda" do PDF sintético da simulação (e2e/fixtures).
await db.insert(unidade).values({
	id: UNIDADE_ID,
	empreendimentoId: EMPREENDIMENTO_ID,
	...UNIDADE,
	andar: 1,
	planta: '2Q',
	quartos: 2,
	metragem: '48.00',
	valor: '180000.00',
})

console.log(
	`percurso semeado: ${CORRETOR.email}, ${CORRESPONDENTE.email}, ${GERENTE.email}; ` +
		`${EMPREENDIMENTO} ${UNIDADE.bloco}/${UNIDADE.numero}`,
)
await pool.end()
