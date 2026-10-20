/**
 * Lapada 2 · volume (18/10): centenas de linhas por cima da semente do percurso + `seed-lapada.ts`, para medir as
 * listas do Hub com dado de verdade. Direto no banco local, como a semente do percurso, respeitando as CHECKs:
 * - 600 clientes (metade do Marcos, metade do Bruno), com CPF válido;
 * - 300 leads da captura (sem cliente, com nome e WhatsApp), em `NOVO`;
 * - 200 leads de clientes da carteira, em `CONTATO_PENDENTE`;
 * - 300 interesses (um por cliente) no empreendimento do percurso.
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import { exigirBancoLocal } from '../percurso/bancoLocal'
import { CORRETOR, EMPREENDIMENTO } from '../percurso/contas'
import { EXTRAS } from './contas'

exigirBancoLocal()

const { db } = await import('@shared/db/drizzle')
const { pool } = await import('@shared/db/drizzle/client')
const { cliente, empreendimento, interesse, lead } = await import('@shared/db/drizzle/schema')
const { eq } = await import('drizzle-orm')

const NOMES = [
	'Ana',
	'Bruno',
	'Carla',
	'Diego',
	'Elisa',
	'Fábio',
	'Gabriela',
	'Heitor',
	'Isabela',
	'João',
	'Larissa',
	'Mateus',
	'Natália',
	'Otávio',
	'Paula',
	'Rafael',
	'Sofia',
	'Tiago',
	'Vitória',
	'William',
]
const SOBRENOMES = [
	'Silva',
	'Souza',
	'Oliveira',
	'Santos',
	'Pereira',
	'Lima',
	'Costa',
	'Ribeiro',
	'Almeida',
	'Carvalho',
	'Gomes',
	'Martins',
	'Araújo',
	'Barbosa',
	'Rocha',
]
const nome = (i: number) =>
	`${NOMES[i % NOMES.length]} ${SOBRENOMES[(i * 7) % SOBRENOMES.length]} ${SOBRENOMES[(i * 3 + 1) % SOBRENOMES.length]}`

function cpf(base: number): string {
	const n = String(100000000 + base)
		.slice(-9)
		.split('')
		.map(Number)
	const dv = (ds: number[]) => {
		const r = (ds.reduce((s, d, i) => s + d * (ds.length + 1 - i), 0) * 10) % 11
		return r === 10 ? 0 : r
	}
	const d1 = dv(n)
	const d2 = dv([...n, d1])
	return [...n, d1, d2].join('')
}

const [emp] = await db
	.select({ id: empreendimento.id })
	.from(empreendimento)
	.where(eq(empreendimento.nome, EMPREENDIMENTO))
if (!emp) throw new Error('rode antes o seed-percurso.ts')
const MARCOS = CORRETOR.id
const BRUNO = EXTRAS.corretor2.id

const agora = Date.now()
const clientes = Array.from({ length: 600 }, (_, i) => ({
	id: randomUUID(),
	cpf: cpf(500000 + i * 37),
	nome: nome(i),
	email: `cliente${i}@exemplo.com.br`,
	telefone: `8398${String(1000000 + i).slice(-7)}`,
	corretorId: i % 2 === 0 ? MARCOS : BRUNO,
	origem: 'HUB' as const,
	createdAt: new Date(agora - i * 3_600_000),
	updatedAt: new Date(agora - i * 3_600_000),
}))
for (let i = 0; i < clientes.length; i += 200) await db.insert(cliente).values(clientes.slice(i, i + 200))

const ORIGENS = ['INSTAGRAM', 'FACEBOOK', 'SITE', 'WHATSAPP', 'INDICACAO'] as const
const daCaptura = Array.from({ length: 300 }, (_, i) => ({
	id: randomUUID(),
	clienteId: null,
	estado: 'NOVO',
	origem: ORIGENS[i % ORIGENS.length],
	nome: nome(1000 + i),
	telefone: `8397${String(2000000 + i).slice(-7)}`,
	campanha: 'lancamento-acacias',
	createdAt: new Date(agora - i * 1_800_000),
	updatedAt: new Date(agora - i * 1_800_000),
}))
await db.insert(lead).values(daCaptura)

const daCarteira = clientes.slice(0, 200).map((c, i) => ({
	id: randomUUID(),
	clienteId: c.id,
	estado: 'CONTATO_PENDENTE',
	origem: ORIGENS[i % ORIGENS.length],
	createdAt: c.createdAt,
	updatedAt: c.createdAt,
}))
await db.insert(lead).values(daCarteira)

const interesses = clientes.slice(200, 500).map(c => ({
	id: randomUUID(),
	clienteId: c.id,
	empreendimentoId: emp.id,
	preferenciaAndar: 'TERREO' as const,
	corretorId: c.corretorId,
	estado: 'RECEBIDO' as const,
	createdAt: c.createdAt,
	updatedAt: c.createdAt,
}))
await db.insert(interesse).values(interesses)

console.log(
	`volume: ${clientes.length} clientes, ${daCaptura.length + daCarteira.length} leads, ${interesses.length} interesses`,
)
await pool.end()
