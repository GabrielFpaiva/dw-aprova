import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { Lead } from '@lead/entities'
import { EstadoLead, OrigemDoLead, TriagemDoLead } from '@lead/enums'
import { INSTANCE_REGISTRY } from '@lead/registry'
import { db } from '@shared/db/drizzle'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID as CORRESPONDENTE_SEMEADO,
	CORRETOR_ID,
	OUTRO_CORRETOR,
	PAGINA_INTEIRA,
	semearCorretores,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { sql } from 'drizzle-orm'
import { LeadRepository } from './LeadRepository'
import { MockLeadRepository } from './MockLeadRepository'

const CPF_A = '52998224725'
const CPF_B = '15350946056'

const CORRESPONDENTE_ID = '8f1e2d3c-4b5a-4968-8778-6a5b4c3d2e1f'

describe('LeadRepository', () => {
	let testBed: TestBed
	let leads: LeadRepository
	let clientes: ClienteRepository

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, CLIENTE_REGISTRY],
			tables: TABELAS,
		})
		leads = testBed.resolve(LeadRepository)
		clientes = testBed.resolve(ClienteRepository)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	const clienteSalvo = async (cpf: string, corretorId?: string) => {
		const cliente = Cliente.create({ cpf, corretorId })
		await clientes.save(cliente)
		return cliente
	}

	it('grava e lê pelo id', async () => {
		const cliente = await clienteSalvo(CPF_A)
		const lead = Lead.create({ clienteId: cliente.id.value })
		await leads.save(lead)

		expect((await leads.findByIdNoEscopo(lead.id.value))?.estado).toBe(EstadoLead.NOVO)
	})

	it('acha pelo cliente', async () => {
		const cliente = await clienteSalvo(CPF_A)
		await leads.save(Lead.create({ clienteId: cliente.id.value }))

		expect((await leads.findByClienteId(cliente.id.value))?.clienteId?.value).toBe(cliente.id.value)
	})

	it('preserva o rastro da liberação na ida e na volta', async () => {
		const cliente = await clienteSalvo(CPF_A)
		const lead = Lead.create({ clienteId: cliente.id.value })
		lead.liberar({ motivo: 'Comprovou renda por fora', usuarioId: CORRETOR_ID })
		await leads.save(lead)

		const lido = await leads.findByIdNoEscopo(lead.id.value)

		expect(lido?.estado).toBe(EstadoLead.RECUPERADO)
		expect(lido?.motivoLiberacao).toBe('Comprovou renda por fora')
		expect(lido?.liberadoPor?.value).toBe(CORRETOR_ID)
		expect(lido?.liberadoEm).toBeInstanceOf(Date)
	})

	it('preserva a origem e a observação do cadastro, pelo save e pelo insertOrFind', async () => {
		const a = await clienteSalvo(CPF_A)
		const b = await clienteSalvo(CPF_B)
		const pelaGravacao = Lead.create({
			clienteId: a.id.value,
			origem: OrigemDoLead.PLANTAO_LOJA,
			observacao: 'veio no plantão de sábado',
		})
		await leads.save(pelaGravacao)
		pelaGravacao.registrarContato(EstadoLead.CONTATO_PENDENTE)
		await leads.save(pelaGravacao)
		await leads.insertOrFind(
			Lead.create({ clienteId: b.id.value, origem: OrigemDoLead.SITE, observacao: 'pediu retorno' }),
		)

		const lidoA = await leads.findByClienteId(a.id.value)
		const lidoB = await leads.findByClienteId(b.id.value)

		expect([lidoA?.origem, lidoA?.observacao]).toEqual([
			OrigemDoLead.PLANTAO_LOJA,
			'veio no plantão de sábado',
		])
		expect([lidoB?.origem, lidoB?.observacao]).toEqual([OrigemDoLead.SITE, 'pediu retorno'])
	})

	it('o banco recusa uma origem fora da lista', async () => {
		const cliente = await clienteSalvo(CPF_A)
		const lead = Lead.create({ clienteId: cliente.id.value })
		await leads.save(lead)

		const erro = await erroDe(db.execute(sql`update lead set origem = 'TIKTOK' where id = ${lead.id.value}`))
		expect(JSON.stringify(erro.cause ?? erro.message)).toContain('lead_origem_valida')
	})

	it('preserva a origem comercial e o corretor de origem (task 60), sem mexer neles no save', async () => {
		const cliente = await clienteSalvo(CPF_A, OUTRO_CORRETOR)
		const lead = Lead.create({ clienteId: cliente.id.value, corretorOrigemId: CORRETOR_ID })
		await leads.insertOrFind(lead)
		lead.registrarContato(EstadoLead.CONTATO_PENDENTE)
		await leads.save(lead)

		const lido = await leads.findByClienteId(cliente.id.value)
		expect(lido?.corretorOrigemId?.value).toBe(CORRETOR_ID)
		expect(lido?.estado).toBe(EstadoLead.CONTATO_PENDENTE)
	})

	describe('captura (task 60): o lead antes do CPF', () => {
		const capturado = (telefone = '83999998888') =>
			Lead.capturar({
				nome: 'Ana Souza',
				telefone,
				origem: OrigemDoLead.INSTAGRAM,
				campanha: 'lancamento-jardins',
				anuncio: 'video-01',
				link: 'https://dwimoveisjp.com.br/quero?utm_source=instagram&utm_campaign=lancamento-jardins',
				corretorOrigemId: CORRETOR_ID,
			})

		it('grava sem cliente e volta com o contato e a origem', async () => {
			const lead = capturado()
			expect((await leads.capturar(lead)).id.value).toBe(lead.id.value)

			const lido = await leads.findByIdNoEscopo(lead.id.value)
			expect(lido?.clienteId).toBeNull()
			expect([lido?.nome, lido?.telefone]).toEqual(['Ana Souza', '83999998888'])
			expect([lido?.origem, lido?.campanha, lido?.anuncio, lido?.corretorOrigemId?.value]).toEqual([
				OrigemDoLead.INSTAGRAM,
				'lancamento-jardins',
				'video-01',
				CORRETOR_ID,
			])
			expect(lido?.link).toContain('utm_campaign=lancamento-jardins')
		})

		it('completar a observação só preenche a vazia (a Duda, entrega 5), no banco e no mock', async () => {
			const mock = new MockLeadRepository(clientes)
			for (const repo of [leads, mock]) {
				const vazio = capturado(repo === leads ? '83911110000' : '83911110001')
				await repo.capturar(vazio)
				await repo.completarObservacao(vazio.id.value, 'Renda R$ 2.800.')
				await repo.completarObservacao(vazio.id.value, 'outra')
				const lido = await repo.findByIdNoEscopo(vazio.id.value)
				expect(lido?.observacao).toBe('Renda R$ 2.800.')
			}
		})

		it('o mesmo telefone de novo devolve o lead que já está na fila, sem duplicar', async () => {
			const primeiro = capturado()
			await leads.capturar(primeiro)

			const segundo = await leads.capturar(capturado())

			expect(segundo.id.value).toBe(primeiro.id.value)
			expect(await leads.findMany({ tipo: 'TODOS' }, PAGINA_INTEIRA)).toHaveLength(1)
		})

		it('telefones diferentes são leads diferentes', async () => {
			await leads.capturar(capturado('83999998888'))
			await leads.capturar(capturado('83988887777'))

			expect(await leads.findMany({ tipo: 'TODOS' }, PAGINA_INTEIRA)).toHaveLength(2)
		})

		it('só o TODOS acha o lead sem cliente: não é de carteira nenhuma', async () => {
			const lead = capturado()
			await leads.capturar(lead)

			expect(await leads.findById(lead.id.value, { tipo: 'CARTEIRA', corretorId: CORRETOR_ID })).toBeNull()
			expect(await leads.findMany({ tipo: 'CARTEIRA', corretorId: CORRETOR_ID }, PAGINA_INTEIRA)).toEqual([])
			expect((await leads.findById(lead.id.value, { tipo: 'TODOS' }))?.id.value).toBe(lead.id.value)
		})

		it('com responsável (task 63), entra na carteira dele e só na dele', async () => {
			const lead = capturado()
			await leads.capturar(lead)
			lead.receberResponsavel(CORRETOR_ID)
			await leads.gravarResponsavel(lead)

			const carteira = { tipo: 'CARTEIRA', corretorId: CORRETOR_ID } as const
			expect((await leads.findById(lead.id.value, carteira))?.responsavelId?.value).toBe(CORRETOR_ID)
			expect((await leads.findMany(carteira, PAGINA_INTEIRA)).map(l => l.id.value)).toEqual([lead.id.value])
			const alheia = { tipo: 'CARTEIRA', corretorId: OUTRO_CORRETOR } as const
			expect(await leads.findById(lead.id.value, alheia)).toBeNull()
			expect(await leads.findMany(alheia, PAGINA_INTEIRA)).toEqual([])
		})

		it('gravar o responsável não mexe no "esperando desde" (updated_at) nem no estado', async () => {
			const lead = capturado()
			await leads.capturar(lead)
			const antes = (
				await db.execute<{ updated_at: string }>(sql`select updated_at from lead where id = ${lead.id.value}`)
			).rows[0]?.updated_at
			lead.receberResponsavel(CORRETOR_ID)
			await leads.gravarResponsavel(lead)

			const depois = (
				await db.execute<{ updated_at: string; responsavel_id: string }>(
					sql`select updated_at, responsavel_id from lead where id = ${lead.id.value}`,
				)
			).rows[0]
			expect(depois?.responsavel_id).toBe(CORRETOR_ID)
			expect(String(depois?.updated_at)).toBe(String(antes))
		})

		it('o banco recusa responsável no lead que tem cliente', async () => {
			const cliente = await clienteSalvo(CPF_A, CORRETOR_ID)
			const lead = Lead.create({ clienteId: cliente.id.value })
			await leads.save(lead)

			const erro = await erroDe(
				db.execute(sql`update lead set responsavel_id = ${CORRETOR_ID} where id = ${lead.id.value}`),
			)
			expect(JSON.stringify(erro.cause ?? erro.message)).toContain('lead_responsavel_so_na_captura')
		})

		it('o banco recusa lead sem cliente e sem contato', async () => {
			const lead = capturado()
			await leads.capturar(lead)

			const erro = await erroDe(db.execute(sql`update lead set telefone = null where id = ${lead.id.value}`))
			expect(JSON.stringify(erro.cause ?? erro.message)).toContain('lead_tem_contato')
		})
	})

	it('regrava o mesmo lead sem duplicar', async () => {
		const cliente = await clienteSalvo(CPF_A)
		const lead = Lead.create({ clienteId: cliente.id.value })
		await leads.save(lead)

		lead.registrarContato(EstadoLead.CONTATO_PENDENTE)
		await leads.save(lead)

		expect((await leads.findByIdNoEscopo(lead.id.value))?.estado).toBe(EstadoLead.CONTATO_PENDENTE)
		expect(await leads.findMany({ tipo: 'TODOS' }, PAGINA_INTEIRA)).toHaveLength(1)
	})

	describe('triagem (task 62)', () => {
		beforeEach(async () => {
			await testBed.reset()
			await semearEquipeCompleta()
		})

		it('grava e relê a triagem e a delegação', async () => {
			const cliente = await clienteSalvo(CPF_A)
			const lead = Lead.create({ clienteId: cliente.id.value })
			await leads.save(lead)

			lead.delegarTriagem(CORRESPONDENTE_SEMEADO)
			await leads.save(lead)
			const delegado = await leads.findByIdNoEscopo(lead.id.value)
			expect(delegado?.triagemDelegadaA?.value).toBe(CORRESPONDENTE_SEMEADO)
			expect(delegado?.triagemDelegadaEm).toBeInstanceOf(Date)

			lead.triar({ triagem: TriagemDoLead.OUTRO, descricao: 'mora em outra cidade', usuarioId: ADMIN_ID })
			await leads.save(lead)
			const triado = await leads.findByIdNoEscopo(lead.id.value)
			expect(triado?.triagem).toBe(TriagemDoLead.OUTRO)
			expect(triado?.triagemDescricao).toBe('mora em outra cidade')
			expect(triado?.triadaPor?.value).toBe(ADMIN_ID)
			expect(triado?.triadaEm).toBeInstanceOf(Date)
			expect(triado?.triagemDelegadaA).toBeNull()
		})

		it('salvarTriagem grava só a triagem, sem mexer na espera da fila (updated_at)', async () => {
			const cliente = await clienteSalvo(CPF_A)
			const lead = Lead.create({ clienteId: cliente.id.value })
			await leads.save(lead)
			await db.execute(sql`update lead set updated_at = '2026-09-01T12:00:00Z' where id = ${lead.id.value}`)

			lead.delegarTriagem(CORRESPONDENTE_SEMEADO)
			await leads.salvarTriagem(lead)
			lead.triar({ triagem: TriagemDoLead.NOME_SUJO, usuarioId: CORRESPONDENTE_SEMEADO })
			await leads.salvarTriagem(lead)

			const { rows } = await db.execute<{ updated_at: string; triagem: string }>(
				sql`select updated_at, triagem from lead where id = ${lead.id.value}`,
			)
			expect(new Date(rows[0]!.updated_at).toISOString()).toBe('2026-09-01T12:00:00.000Z')
			expect(rows[0]!.triagem).toBe('NOME_SUJO')
		})

		it('o banco recusa OUTRO sem descrição e triagem fora da lista', async () => {
			const cliente = await clienteSalvo(CPF_A)
			const lead = Lead.create({ clienteId: cliente.id.value })
			await leads.save(lead)

			const semDescricao = await erroDe(
				db.execute(
					sql`update lead set triagem = 'OUTRO', triada_por = ${ADMIN_ID}, triada_em = now() where id = ${lead.id.value}`,
				),
			)
			expect(JSON.stringify(semDescricao.cause ?? semDescricao.message)).toContain(
				'lead_triagem_outro_exige_descricao',
			)
			const foraDaLista = await erroDe(
				db.execute(
					sql`update lead set triagem = 'TALVEZ', triada_por = ${ADMIN_ID}, triada_em = now() where id = ${lead.id.value}`,
				),
			)
			expect(JSON.stringify(foraDaLista.cause ?? foraDaLista.message)).toContain('lead_triagem_valida')
		})
	})

	describe('insertOrFind', () => {
		it('abre o lead de quem ainda não tem', async () => {
			const cliente = await clienteSalvo(CPF_A)
			const lead = Lead.create({ clienteId: cliente.id.value })

			const persistido = await leads.insertOrFind(lead)

			expect(persistido.id.value).toBe(lead.id.value)
		})

		it('devolve o lead que o cliente já tem em vez de estourar', async () => {
			const cliente = await clienteSalvo(CPF_A)
			const primeiro = Lead.create({ clienteId: cliente.id.value })
			await leads.save(primeiro)

			const persistido = await leads.insertOrFind(Lead.create({ clienteId: cliente.id.value }))

			expect(persistido.id.value).toBe(primeiro.id.value)
			expect(await leads.findMany({ tipo: 'TODOS' }, PAGINA_INTEIRA)).toHaveLength(1)
		})
	})

	describe('findById com escopo', () => {
		it('CARTEIRA acha o lead do cliente do corretor', async () => {
			const meu = await clienteSalvo(CPF_A, CORRETOR_ID)
			const lead = Lead.create({ clienteId: meu.id.value })
			await leads.save(lead)

			const achado = await leads.findById(lead.id.value, { tipo: 'CARTEIRA', corretorId: CORRETOR_ID })

			expect(achado?.id.value).toBe(lead.id.value)
		})

		it('CARTEIRA não acha o lead de carteira alheia', async () => {
			const alheio = await clienteSalvo(CPF_B, OUTRO_CORRETOR)
			const lead = Lead.create({ clienteId: alheio.id.value })
			await leads.save(lead)

			expect(await leads.findById(lead.id.value, { tipo: 'CARTEIRA', corretorId: CORRETOR_ID })).toBeNull()
		})

		it('TODOS acha qualquer um, e NENHUM não acha nenhum', async () => {
			const alheio = await clienteSalvo(CPF_B, OUTRO_CORRETOR)
			const lead = Lead.create({ clienteId: alheio.id.value })
			await leads.save(lead)

			expect((await leads.findById(lead.id.value, { tipo: 'TODOS' }))?.id.value).toBe(lead.id.value)
			expect(await leads.findById(lead.id.value, { tipo: 'NENHUM' })).toBeNull()
		})

		it('ATRIBUIDOS não acha lead nenhum, nem o do cliente sem carteira', async () => {
			const meu = await clienteSalvo(CPF_A, CORRETOR_ID)
			const lead = Lead.create({ clienteId: meu.id.value })
			await leads.save(lead)

			const escopo = { tipo: 'ATRIBUIDOS', correspondenteId: CORRESPONDENTE_ID } as const
			expect(await leads.findById(lead.id.value, escopo)).toBeNull()
		})

		it('cliente sem carteira não é de ninguém', async () => {
			const semDono = await clienteSalvo(CPF_A)
			const lead = Lead.create({ clienteId: semDono.id.value })
			await leads.save(lead)

			expect(await leads.findById(lead.id.value, { tipo: 'CARTEIRA', corretorId: CORRETOR_ID })).toBeNull()
		})
	})

	/**
	 * A trava é o que impede duas transições simultâneas de se sobrescreverem. Provar isso
	 * com duas promessas soltas não vale: elas podem se serializar por acaso e o teste
	 * passaria contra o código sem trava. Aqui a prova é o próprio Postgres — a transação B
	 * só é liberada depois que o banco confirma, em `pg_blocking_pids`, que alguém está
	 * esperando uma trava. Sem `FOR UPDATE` ninguém espera, e a espera estoura.
	 */
	describe('findById trava a linha para quem vai gravar', () => {
		const ESCOPO = { tipo: 'CARTEIRA', corretorId: CORRETOR_ID } as const

		/** Espera o banco relatar uma sessão bloqueada por outra. Devolve se chegou a ver. */
		const alguemEsperandoTrava = async (timeoutMs = 3000): Promise<boolean> => {
			const limite = Date.now() + timeoutMs
			while (Date.now() < limite) {
				const { rows } = await db.execute<{ bloqueados: number }>(sql`
					select count(*)::int as bloqueados
					from pg_stat_activity
					where datname = current_database() and cardinality(pg_blocking_pids(pid)) > 0
				`)
				if (Number(rows[0]?.bloqueados ?? 0) > 0) return true
				await new Promise(resolve => setTimeout(resolve, 25))
			}
			return false
		}

		it('a segunda transição espera a primeira commitar e relê o estado novo', async () => {
			const cliente = await clienteSalvo(CPF_A, CORRETOR_ID)
			const lead = Lead.create({ clienteId: cliente.id.value })
			await leads.save(lead)

			let avisarQueEscreveu = () => {}
			const escreveu = new Promise<void>(resolve => {
				avisarQueEscreveu = resolve
			})
			let liberarCommit = () => {}
			const podeCommitar = new Promise<void>(resolve => {
				liberarCommit = resolve
			})

			const transacaoA = db.transaction(async tx => {
				const carregado = await leads.findById(lead.id.value, ESCOPO, tx)
				carregado?.registrarContato(EstadoLead.CONTATO_PENDENTE)
				if (carregado) await leads.save(carregado, tx)
				avisarQueEscreveu()
				await podeCommitar
			})

			await escreveu

			let estadoVistoPorB: EstadoLead | undefined
			const transacaoB = db.transaction(async tx => {
				estadoVistoPorB = (await leads.findById(lead.id.value, ESCOPO, tx))?.estado
			})

			const esperou = await alguemEsperandoTrava()
			liberarCommit()
			await transacaoA
			await transacaoB

			expect(esperou).toBe(true)
			expect(estadoVistoPorB).toBe(EstadoLead.CONTATO_PENDENTE)
		})
	})

	describe('findMany', () => {
		it('CARTEIRA devolve só os leads dos clientes do corretor', async () => {
			const meu = await clienteSalvo(CPF_A, CORRETOR_ID)
			const alheio = await clienteSalvo(CPF_B, OUTRO_CORRETOR)
			await leads.save(Lead.create({ clienteId: meu.id.value }))
			await leads.save(Lead.create({ clienteId: alheio.id.value }))

			const encontrados = await leads.findMany({ tipo: 'CARTEIRA', corretorId: CORRETOR_ID }, PAGINA_INTEIRA)

			expect(encontrados).toHaveLength(1)
			expect(encontrados[0]?.clienteId?.value).toBe(meu.id.value)
		})

		it('TODOS devolve a fila inteira', async () => {
			const meu = await clienteSalvo(CPF_A, CORRETOR_ID)
			const alheio = await clienteSalvo(CPF_B, OUTRO_CORRETOR)
			await leads.save(Lead.create({ clienteId: meu.id.value }))
			await leads.save(Lead.create({ clienteId: alheio.id.value }))

			expect(await leads.findMany({ tipo: 'TODOS' }, PAGINA_INTEIRA)).toHaveLength(2)
		})

		it('NENHUM devolve vazio', async () => {
			const cliente = await clienteSalvo(CPF_A, CORRETOR_ID)
			await leads.save(Lead.create({ clienteId: cliente.id.value }))

			expect(await leads.findMany({ tipo: 'NENHUM' }, PAGINA_INTEIRA)).toEqual([])
		})

		/**
		 * O correspondente entra depois que a venda começa: a fila de lead não é dele. Sem
		 * este caso tratado, ele cairia no ramo de quem alcança tudo e leria a fila inteira —
		 * uma falha de permissão que não quebra compilação nenhuma.
		 */
		it('ATRIBUIDOS devolve vazio: lead não é do correspondente', async () => {
			const cliente = await clienteSalvo(CPF_A, CORRETOR_ID)
			await leads.save(Lead.create({ clienteId: cliente.id.value }))

			const fila = await leads.findMany(
				{ tipo: 'ATRIBUIDOS', correspondenteId: CORRESPONDENTE_ID },
				PAGINA_INTEIRA,
			)

			expect(fila).toEqual([])
		})
	})
})
