/**
 * Semente do e2e do app do cliente (`packages/app/e2e`, task 29, frente 3): os clientes de `app-e2e/dados.ts`, o
 * corretor do link e o imóvel publicado do explorar. **Apaga antes de semear** (`TRUNCATE ... CASCADE` nas tabelas da bateria), por isso só roda em
 * banco local (`exigirBancoLocal`) e, como a bateria da API, só com a trava do 5437: quem chama é o
 * `packages/app/e2e/rodar.ts`, que a toma antes do Playwright e a solta no fim.
 *
 * O banco é o `postgres` do 5437, o mesmo da bateria e do percurso: um banco novo não recebe as migrations (o
 * `pg_cron` só existe no banco configurado no Supabase local), então a separação entre agentes é a trava.
 *
 * Uso, de dentro de `packages/api`:
 *   DATABASE_URL='postgres://postgres:postgres@127.0.0.1:5437/postgres' bun scripts/seed-app.ts
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import {
	CADASTRADOS,
	COMPRA,
	CONTATO,
	CONTATO_DO_SEED,
	CORRETOR_DO_LINK,
	DADOS_DO_CORRETOR_DO_LINK,
	EMPREENDIMENTO_DO_APP,
	LEAD_DA_CAPTURA,
	SEM_EMAIL,
} from './app-e2e/dados'
import { exigirBancoLocal } from './percurso/bancoLocal'

exigirBancoLocal()

const { db } = await import('@shared/db/drizzle')
const { pool } = await import('@shared/db/drizzle/client')
const { cliente, empreendimento, interesse, jornada, usuario } = await import('@shared/db/drizzle/schema')
const { Papel } = await import('@shared/auth')
const { TABELAS, semearContaDeAcesso, truncar } = await import('../tests/support/semear')
const { criarLeadDaCaptura, criarNegociacao } = await import('../tests/support/hub')

await truncar(TABELAS)

await semearContaDeAcesso(CORRETOR_DO_LINK.id)
await db.insert(usuario).values({
	id: CORRETOR_DO_LINK.id,
	nome: 'Corretor do Link',
	email: 'corretor.link@dwaprova.dev',
	papel: Papel.CORRETOR,
	codigoCorretor: CORRETOR_DO_LINK.codigo,
	// com o WhatsApp, a Minha compra mostra o botão do corretor (task 31)
	...DADOS_DO_CORRETOR_DO_LINK,
})

await db.insert(cliente).values([
	...Object.values(CADASTRADOS).map(c => ({
		id: c.id,
		cpf: c.cpf,
		email: c.email,
		origem: 'HUB' as const,
		// task 119: sem nome e WhatsApp no cadastro, a guarda leva toda entrada à 05K; o e2e do contato é o que testa isso
		...CONTATO_DO_SEED,
	})),
	// task 119, D5: em análise e sem contato (a tela do contato antes dos imóveis), e a jornada que o cadastro já tem
	{
		id: CONTATO.emAnalise.id,
		cpf: CONTATO.emAnalise.cpf,
		email: CONTATO.emAnalise.email,
		origem: 'HUB' as const,
	},
	{ id: SEM_EMAIL.id, cpf: SEM_EMAIL.cpf, origem: 'HUB' as const },
	// task 31: o documento que falta na Minha compra é um só da segunda leva. Desde a #297 (task 105) é a certidão de
	// nascimento da solteira; antes, era o extrato da renda informal, que passou para a primeira leva
	...Object.values(COMPRA).map(c => ({
		id: c.id,
		cpf: c.cpf,
		email: c.email,
		origem: 'HUB' as const,
		...CONTATO_DO_SEED,
		...(c.id === COMPRA.negociacao.id || c.id === COMPRA.envio.id
			? { rendaTipo: 'INFORMAL' as const, estadoCivil: 'SOLTEIRO' as const }
			: {}),
		// task 114: a saudação do Explorar com o primeiro nome, gravado em maiúsculas como o Hub pode gravar
		...(c.id === COMPRA.interesse.id ? { nome: 'ANA PAULA TESTE' } : {}),
	})),
])

await db.insert(empreendimento).values({
	id: EMPREENDIMENTO_DO_APP.id,
	nome: EMPREENDIMENTO_DO_APP.nome,
	endereco: {
		logradouro: 'Rua das Acácias',
		numero: '120',
		bairro: EMPREENDIMENTO_DO_APP.bairro,
		cidade: 'João Pessoa',
		uf: 'PB',
		cep: '58055-000',
	},
	descricao: 'Empreendimento do e2e do app.',
	caracteristicas: [...EMPREENDIMENTO_DO_APP.caracteristicas],
	galeria: [],
	publicado: true,
	valor: EMPREENDIMENTO_DO_APP.valor,
})

// task 31: um interesse aberto sem negociação (a 19.1) e uma negociação ativa (a 20)
await db.insert(interesse).values({
	id: randomUUID(),
	clienteId: COMPRA.interesse.id,
	empreendimentoId: EMPREENDIMENTO_DO_APP.id,
	preferenciaAndar: 'TERREO',
	corretorId: CORRETOR_DO_LINK.id,
})
await criarNegociacao({
	clienteId: COMPRA.negociacao.id,
	unidadeId: null,
	empreendimentoId: EMPREENDIMENTO_DO_APP.id,
	preferenciaAndar: 'TERREO',
	corretorId: CORRETOR_DO_LINK.id,
})
// a 20.1: o cliente que envia o documento que falta pelo app
await criarNegociacao({
	clienteId: COMPRA.envio.id,
	unidadeId: null,
	empreendimentoId: EMPREENDIMENTO_DO_APP.id,
	preferenciaAndar: 'TERREO',
	corretorId: CORRETOR_DO_LINK.id,
})

// task 119, D5: o cliente em análise sem contato, e o lead da captura que já tem um WhatsApp (D-13)
await db.insert(jornada).values({
	id: randomUUID(),
	clienteId: CONTATO.emAnalise.id,
	estado: 'EM_ANALISE',
	// 0: a entrada confere o número contra o máximo da renda (`JORNADA_CORROMPIDA`), e este cliente não enviou nada
	documentosEnviados: 0,
})
await criarLeadDaCaptura({ ...LEAD_DA_CAPTURA })

console.log(
	`app semeado: ${Object.keys(CADASTRADOS).length} cadastrados, 1 sem e-mail, corretor ${CORRETOR_DO_LINK.codigo}, ${EMPREENDIMENTO_DO_APP.nome}`,
)
await pool.end()
