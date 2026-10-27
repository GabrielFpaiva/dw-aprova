import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Usuario } from '@equipe/entities'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { CarteiraDoCorretor, RedistribuicaoRepository, UsuarioRepository } from '@equipe/repositories'
import { DefinirDisponibilidade, DesativarUsuario, EditarPermissoes } from '@equipe/usecases'
import { PreAnalise } from '@pre-analise/entities'
import { PreAnaliseRepository } from '@pre-analise/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { lead, negociacao } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	criarCliente,
	criarEmpreendimento,
	criarLeadDaCaptura,
	criarNegociacao,
	criarProcessoCompleto,
	criarUnidade,
	eventosDe,
	semearContaDeAcesso,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq } from 'drizzle-orm'

const como = (id: string, papel: Papel): { usuario: AuthenticatedUser } => ({
	usuario: { id, email: 'quem@dwimoveisjp.com.br', papel },
})

describe('administração da equipe', () => {
	let testBed: TestBed
	let usuarios: UsuarioRepository
	let desativar: DesativarUsuario
	let editar: EditarPermissoes

	const criar = async (papel: Papel, sufixo: string): Promise<Usuario> => {
		const id = randomUUID()
		await semearContaDeAcesso(id)
		const pessoa = Usuario.create({
			id,
			nome: `Pessoa ${sufixo}`,
			email: `${sufixo}-${id.slice(0, 8)}@dwimoveisjp.com.br`,
			papel,
		})
		await usuarios.insert(pessoa)
		return pessoa
	}

	beforeEach(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		await testBed.reset()
		usuarios = testBed.resolve(UsuarioRepository)
		desativar = testBed.resolve(DesativarUsuario)
		editar = testBed.resolve(EditarPermissoes)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('o Gerente desativa alguém da equipe', async () => {
		const admin = await criar(Papel.GERENTE, 'admin')
		const corretor = await criar(Papel.CORRETOR, 'corretor')

		await desativar.execute({ id: corretor.id.value, ativo: false }, como(admin.id.value, Papel.GERENTE))

		expect((await usuarios.findById(corretor.id.value))?.ativo).toBe(false)
		expect((await eventosDe('desativar_usuario'))[0]).toMatchObject({
			entidadeId: corretor.id.value,
			dados: { ativo: false },
		})
	})

	it('e reativa', async () => {
		const admin = await criar(Papel.GERENTE, 'admin')
		const corretor = await criar(Papel.CORRETOR, 'corretor')
		await desativar.execute({ id: corretor.id.value, ativo: false }, como(admin.id.value, Papel.GERENTE))

		await desativar.execute({ id: corretor.id.value, ativo: true }, como(admin.id.value, Papel.GERENTE))

		expect((await usuarios.findById(corretor.id.value))?.ativo).toBe(true)
	})

	/**
	 * Task 62: a triagem delegada a um correspondente volta ao Gerente quando ele sai ou deixa de ser
	 * correspondente. Sem isso o lead ficava na lista de quem não entra mais nela, e a delegação a uma
	 * conta inativa não aparecia em lugar nenhum além da A02.
	 */
	describe('correspondente com triagem delegada', () => {
		const delegadaA = async (id: string) =>
			(await db.select().from(lead).where(eq(lead.id, id)))[0]?.triagemDelegadaA ?? null

		it('desativado, as triagens voltam ao Gerente, e o evento diz quais', async () => {
			const admin = await criar(Papel.GERENTE, 'admin')
			const sai = await criar(Papel.CORRESPONDENTE, 'sai')
			const fica = await criar(Papel.CORRESPONDENTE, 'fica')
			const dele = await criarLeadDaCaptura({ triagemDelegadaA: sai.id.value, triagemDelegadaEm: new Date() })
			const doOutro = await criarLeadDaCaptura({
				triagemDelegadaA: fica.id.value,
				triagemDelegadaEm: new Date(),
			})

			await desativar.execute({ id: sai.id.value, ativo: false }, como(admin.id.value, Papel.GERENTE))

			expect(await delegadaA(dele.id)).toBeNull()
			expect(await delegadaA(doOutro.id)).toBe(fica.id.value)
			expect((await eventosDe('desativar_usuario'))[0]?.dados).toMatchObject({
				triagensDevolvidas: [dele.id],
			})
		})

		it('trocado de papel, também', async () => {
			const admin = await criar(Papel.GERENTE, 'admin')
			const muda = await criar(Papel.CORRESPONDENTE, 'muda')
			const dele = await criarLeadDaCaptura({
				triagemDelegadaA: muda.id.value,
				triagemDelegadaEm: new Date(),
			})

			await editar.execute({ id: muda.id.value, papel: Papel.CORRETOR }, como(admin.id.value, Papel.GERENTE))

			expect(await delegadaA(dele.id)).toBeNull()
			expect((await eventosDe('editar_permissoes'))[0]?.dados).toMatchObject({
				triagensDevolvidas: [dele.id],
			})
		})

		it('sem triagem delegada, o evento fica como era', async () => {
			const admin = await criar(Papel.GERENTE, 'admin')
			const sai = await criar(Papel.CORRESPONDENTE, 'sai')
			await desativar.execute({ id: sai.id.value, ativo: false }, como(admin.id.value, Papel.GERENTE))
			expect((await eventosDe('desativar_usuario'))[0]?.dados).toEqual({ ativo: false })
		})
	})

	/**
	 * Anexo B, item 43: o correspondente saía em um clique e os processos abertos ficavam presos a uma
	 * conta inativa — ninguém os via na fila. Agora, com processo aberto, ele só sai passando os
	 * processos a outro correspondente ativo, na mesma transação, com o rastro da redistribuição.
	 */
	describe('correspondente com processos abertos', () => {
		const montar = async () => {
			const admin = await criar(Papel.GERENTE, 'admin')
			const corretor = await criar(Papel.CORRETOR, 'corretor')
			const sai = await criar(Papel.CORRESPONDENTE, 'sai')
			const fica = await criar(Papel.CORRESPONDENTE, 'fica')
			const e = await criarEmpreendimento()
			const negociacaoCom = async (
				correspondenteId: string,
				extra: Partial<typeof negociacao.$inferInsert> = {},
			) => {
				const c = await criarCliente()
				const u = await criarUnidade(e.id)
				return criarNegociacao({
					clienteId: c.id,
					unidadeId: u.id,
					corretorId: corretor.id.value,
					correspondenteId,
					etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
					...extra,
				})
			}
			const aberta = await negociacaoCom(sai.id.value)
			const encerrada = await negociacaoCom(sai.id.value, { etapa: 'CANCELADA', encerradaEm: new Date() })
			return { admin, corretor, sai, fica, aberta, encerrada }
		}
		const correspondenteDe = async (id: string) =>
			(await db.select().from(negociacao).where(eq(negociacao.id, id)))[0]?.correspondenteId

		it('sem destino, recusa e ele continua ativo', async () => {
			const { admin, sai } = await montar()
			const { error } = await tryCatchAsync(() =>
				desativar.execute({ id: sai.id.value, ativo: false }, como(admin.id.value, Papel.GERENTE)),
			)
			expect((error as BaseError).code).toBe('PROCESSOS_SEM_DESTINO')
			expect((await usuarios.findById(sai.id.value))?.ativo).toBe(true)
		})

		it('com destino, os processos abertos vão para ele, com rastro e auditoria', async () => {
			const { admin, sai, fica, aberta, encerrada } = await montar()
			await desativar.execute(
				{ id: sai.id.value, ativo: false, destinoId: fica.id.value },
				como(admin.id.value, Papel.GERENTE),
			)
			expect((await usuarios.findById(sai.id.value))?.ativo).toBe(false)
			expect(await correspondenteDe(aberta.id)).toBe(fica.id.value)
			// a encerrada fica como estava: é histórico de quem saiu
			expect(await correspondenteDe(encerrada.id)).toBe(sai.id.value)
			expect(
				await testBed
					.resolve<RedistribuicaoRepository>(RedistribuicaoRepository)
					.listarPorProcesso(aberta.id),
			).toEqual([
				{
					processoId: aberta.id,
					origemId: sai.id.value,
					destinoId: fica.id.value,
					movidoPor: admin.id.value,
				},
			])
			expect((await eventosDe('desativar_usuario'))[0]).toMatchObject({
				entidadeId: sai.id.value,
				dados: {
					ativo: false,
					destinoId: fica.id.value,
					destinoNome: fica.nome,
					processoIds: [aberta.id],
				},
			})
		})

		it('o destino é outro correspondente ativo, e não um corretor', async () => {
			const { admin, corretor, sai, aberta } = await montar()
			const { error } = await tryCatchAsync(() =>
				desativar.execute(
					{ id: sai.id.value, ativo: false, destinoId: corretor.id.value },
					como(admin.id.value, Papel.GERENTE),
				),
			)
			expect((error as BaseError).code).toBe('DESTINO_INVALIDO')
			expect((await usuarios.findById(sai.id.value))?.ativo).toBe(true)
			expect(await correspondenteDe(aberta.id)).toBe(sai.id.value)
		})

		it('o destino não pode ser ele mesmo', async () => {
			const { admin, sai } = await montar()
			const { error } = await tryCatchAsync(() =>
				desativar.execute(
					{ id: sai.id.value, ativo: false, destinoId: sai.id.value },
					como(admin.id.value, Papel.GERENTE),
				),
			)
			expect((error as BaseError).code).toBe('DESTINO_INVALIDO')
		})

		it('sem processo aberto, sai direto', async () => {
			const { admin, fica } = await montar()
			await desativar.execute({ id: fica.id.value, ativo: false }, como(admin.id.value, Papel.GERENTE))
			expect((await usuarios.findById(fica.id.value))?.ativo).toBe(false)
		})
	})

	it('ninguém se desativa: o Gerente ficaria trancado do lado de fora', async () => {
		const admin = await criar(Papel.GERENTE, 'admin')
		await criar(Papel.GERENTE, 'outro')

		const { error } = await tryCatchAsync(() =>
			desativar.execute({ id: admin.id.value, ativo: false }, como(admin.id.value, Papel.GERENTE)),
		)

		expect((error as BaseError).code).toBe('NAO_PODE_DESATIVAR_A_SI_MESMO')
		expect((await usuarios.findById(admin.id.value))?.ativo).toBe(true)
	})

	/**
	 * Quando resta um Gerente ativo, quem tenta desativá-lo é necessariamente ele
	 * mesmo — qualquer outro Gerente seria um segundo ativo. Por isso a resposta
	 * aqui é `NAO_PODE_DESATIVAR_A_SI_MESMO`, e não `ULTIMO_GERENTE`: as duas regras
	 * protegem o mesmo estado, e a de si mesmo é verificada primeiro.
	 */
	it('o último Gerente ativo não consegue sair, e a casa não fica sem Gerente', async () => {
		const admin = await criar(Papel.GERENTE, 'admin')
		const unico = await criar(Papel.GERENTE, 'unico')
		await desativar.execute({ id: unico.id.value, ativo: false }, como(admin.id.value, Papel.GERENTE))

		const { error } = await tryCatchAsync(() =>
			desativar.execute({ id: admin.id.value, ativo: false }, como(admin.id.value, Papel.GERENTE)),
		)

		expect((error as BaseError).code).toBe('NAO_PODE_DESATIVAR_A_SI_MESMO')
		expect((await usuarios.findById(admin.id.value))?.ativo).toBe(true)
	})

	it('com dois Gerentes ativos, um deles pode ser desativado', async () => {
		const admin = await criar(Papel.GERENTE, 'admin')
		const outro = await criar(Papel.GERENTE, 'outro')

		await desativar.execute({ id: outro.id.value, ativo: false }, como(admin.id.value, Papel.GERENTE))

		expect((await usuarios.findById(outro.id.value))?.ativo).toBe(false)
	})

	it('rebaixar o último Gerente tem o mesmo efeito, e a mesma recusa', async () => {
		const unico = await criar(Papel.GERENTE, 'unico')

		const { error } = await tryCatchAsync(() =>
			editar.execute({ id: unico.id.value, papel: Papel.CORRETOR }, como(unico.id.value, Papel.GERENTE)),
		)

		expect((error as BaseError).code).toBe('ULTIMO_GERENTE')
		expect((await usuarios.findById(unico.id.value))?.papel).toBe(Papel.GERENTE)
	})

	it('troca o papel de quem não é o último Gerente', async () => {
		const admin = await criar(Papel.GERENTE, 'admin')
		const corretor = await criar(Papel.CORRETOR, 'corretor')

		await editar.execute(
			{ id: corretor.id.value, papel: Papel.CORRESPONDENTE },
			como(admin.id.value, Papel.GERENTE),
		)

		expect((await usuarios.findById(corretor.id.value))?.papel).toBe(Papel.CORRESPONDENTE)
		expect((await eventosDe('editar_permissoes'))[0]).toMatchObject({
			entidadeId: corretor.id.value,
			autorId: admin.id.value,
			dados: { de: Papel.CORRETOR, para: Papel.CORRESPONDENTE },
		})
	})

	/**
	 * Spec da 25 (review da #255): a troca para o papel que a pessoa já tem não é troca. Com um diálogo velho
	 * (outro Gerente trocou antes), a API gravava e deixava na trilha um `editar_permissoes` com `de` e `para`
	 * iguais. Agora recusa, sem gravar nem auditar.
	 */
	it('o mesmo papel é PAPEL_SEM_MUDANCA, sem evento na trilha', async () => {
		const admin = await criar(Papel.GERENTE, 'admin')
		const corretor = await criar(Papel.CORRETOR, 'corretor')

		const { error } = await tryCatchAsync(() =>
			editar.execute({ id: corretor.id.value, papel: Papel.CORRETOR }, como(admin.id.value, Papel.GERENTE)),
		)

		expect((error as BaseError<string>).code).toBe('PAPEL_SEM_MUDANCA')
		expect(await eventosDe('editar_permissoes')).toHaveLength(0)
		expect((await usuarios.findById(corretor.id.value))?.papel).toBe(Papel.CORRETOR)
	})

	it('trocar de papel não devolve nem retira o código do corretor', async () => {
		const admin = await criar(Papel.GERENTE, 'admin')
		const corretor = await criar(Papel.CORRETOR, 'corretor')
		const codigo = corretor.codigoCorretor?.value

		await editar.execute({ id: corretor.id.value, papel: Papel.GERENTE }, como(admin.id.value, Papel.GERENTE))

		expect((await usuarios.findById(corretor.id.value))?.codigoCorretor?.value).toBe(codigo)
	})

	/** Task 69: o `FINANCEIRO` entra na troca de papel, com as mesmas travas dos outros papéis. */
	it('troca para financeiro e de volta, com evento', async () => {
		const admin = await criar(Papel.GERENTE, 'admin')
		const correspondente = await criar(Papel.CORRESPONDENTE, 'correspondente')

		await editar.execute(
			{ id: correspondente.id.value, papel: Papel.FINANCEIRO },
			como(admin.id.value, Papel.GERENTE),
		)
		expect((await usuarios.findById(correspondente.id.value))?.papel).toBe(Papel.FINANCEIRO)
		expect((await eventosDe('editar_permissoes'))[0]?.dados).toEqual({
			de: Papel.CORRESPONDENTE,
			para: Papel.FINANCEIRO,
		})

		await editar.execute(
			{ id: correspondente.id.value, papel: Papel.CORRESPONDENTE },
			como(admin.id.value, Papel.GERENTE),
		)
		expect((await usuarios.findById(correspondente.id.value))?.papel).toBe(Papel.CORRESPONDENTE)
	})

	it('o último Gerente não vira financeiro', async () => {
		const unico = await criar(Papel.GERENTE, 'unico')

		const { error } = await tryCatchAsync(() =>
			editar.execute({ id: unico.id.value, papel: Papel.FINANCEIRO }, como(unico.id.value, Papel.GERENTE)),
		)

		expect((error as BaseError).code).toBe('ULTIMO_GERENTE')
	})

	/**
	 * O correspondente que troca de papel deixava os processos abertos presos a quem não os alcança mais
	 * (o `FINANCEIRO` não tem negociação nenhuma): como a carteira do corretor, os processos passam antes
	 * (Desativar com destino, ou a redistribuição).
	 */
	it('correspondente com processo aberto não troca de papel', async () => {
		const admin = await criar(Papel.GERENTE, 'admin')
		const correspondente = await criar(Papel.CORRESPONDENTE, 'correspondente')
		const corretor = await criar(Papel.CORRETOR, 'corretor')
		await criarProcessoCompleto({ correspondenteId: correspondente.id.value, corretorId: corretor.id.value })

		for (const papel of [Papel.FINANCEIRO, Papel.CORRETOR, Papel.GERENTE] as const) {
			const { error } = await tryCatchAsync(() =>
				editar.execute({ id: correspondente.id.value, papel }, como(admin.id.value, Papel.GERENTE)),
			)
			expect((error as BaseError).code).toBe('PROCESSOS_NAO_VAZIOS')
		}
		expect((await usuarios.findById(correspondente.id.value))?.papel).toBe(Papel.CORRESPONDENTE)
	})

	it('o financeiro não administra pessoas', async () => {
		const financeiro = await criar(Papel.FINANCEIRO, 'financeiro')
		const alvo = await criar(Papel.CORRETOR, 'alvo')

		const { error } = await tryCatchAsync(() =>
			desativar.execute({ id: alvo.id.value, ativo: false }, como(financeiro.id.value, Papel.FINANCEIRO)),
		)
		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})

	it('recusa quem não existe', async () => {
		const admin = await criar(Papel.GERENTE, 'admin')

		const { error } = await tryCatchAsync(() =>
			desativar.execute({ id: randomUUID(), ativo: false }, como(admin.id.value, Papel.GERENTE)),
		)

		expect((error as BaseError).code).toBe('USUARIO_NAO_ENCONTRADO')
	})

	it('só o Gerente administra pessoas', async () => {
		const admin = await criar(Papel.GERENTE, 'admin')
		const alvo = await criar(Papel.CORRETOR, 'alvo')

		for (const papel of [Papel.CORRETOR, Papel.CORRESPONDENTE]) {
			const negado = await tryCatchAsync(() =>
				editar.execute({ id: alvo.id.value, papel: Papel.CORRESPONDENTE }, como(admin.id.value, papel)),
			)
			expect((negado.error as BaseError).code).toBe('NAO_AUTORIZADO')

			const tambemNegado = await tryCatchAsync(() =>
				desativar.execute({ id: alvo.id.value, ativo: false }, como(admin.id.value, papel)),
			)
			expect((tambemNegado.error as BaseError).code).toBe('NAO_AUTORIZADO')
		}
	})

	/** Spec do Hub sem admin: nenhuma carteira fica presa a uma conta inativa (fase 2B). */
	describe('corretor com carteira', () => {
		const carteira = () => testBed.resolve<CarteiraDoCorretor>(CarteiraDoCorretor)

		it('desativar sem destino é recusado, e nada muda', async () => {
			const gerente = await criar(Papel.GERENTE, 'gerente')
			const corretor = await criar(Papel.CORRETOR, 'corretor')
			await criarCliente({ corretorId: corretor.id.value })

			const { error } = await tryCatchAsync(() =>
				desativar.execute({ id: corretor.id.value, ativo: false }, como(gerente.id.value, Papel.GERENTE)),
			)

			expect((error as BaseError).code).toBe('CARTEIRA_SEM_DESTINO')
			expect((await usuarios.findById(corretor.id.value))?.ativo).toBe(true)
			expect(await carteira().tamanho(corretor.id.value)).toBe(1)
		})

		it('com destino, a carteira muda inteira e a conta fica inativa, na mesma ação', async () => {
			const gerente = await criar(Papel.GERENTE, 'gerente')
			const corretor = await criar(Papel.CORRETOR, 'corretor')
			const destino = await criar(Papel.CORRETOR, 'destino')
			await criarCliente({ corretorId: corretor.id.value })
			await criarCliente({ corretorId: corretor.id.value })

			await desativar.execute(
				{ id: corretor.id.value, ativo: false, destinoId: destino.id.value },
				como(gerente.id.value, Papel.GERENTE),
			)

			expect((await usuarios.findById(corretor.id.value))?.ativo).toBe(false)
			expect(await carteira().tamanho(corretor.id.value)).toBe(0)
			expect(await carteira().tamanho(destino.id.value)).toBe(2)
			expect((await eventosDe('desativar_usuario'))[0]?.dados).toMatchObject({
				ativo: false,
				destinoId: destino.id.value,
			})
		})

		it('destino inválido recusa a desativação inteira', async () => {
			const gerente = await criar(Papel.GERENTE, 'gerente')
			const corretor = await criar(Papel.CORRETOR, 'corretor')
			const correspondente = await criar(Papel.CORRESPONDENTE, 'correspondente')
			await criarCliente({ corretorId: corretor.id.value })

			const { error } = await tryCatchAsync(() =>
				desativar.execute(
					{ id: corretor.id.value, ativo: false, destinoId: correspondente.id.value },
					como(gerente.id.value, Papel.GERENTE),
				),
			)

			expect((error as BaseError).code).toBe('DESTINO_INVALIDO')
			expect((await usuarios.findById(corretor.id.value))?.ativo).toBe(true)
		})

		it('corretor sem carteira desativa sem destino', async () => {
			const gerente = await criar(Papel.GERENTE, 'gerente')
			const corretor = await criar(Papel.CORRETOR, 'corretor')

			await desativar.execute({ id: corretor.id.value, ativo: false }, como(gerente.id.value, Papel.GERENTE))

			expect((await usuarios.findById(corretor.id.value))?.ativo).toBe(false)
		})

		/** Trocar o papel deixaria a carteira com quem não é mais corretor e não alcança nada dela. */
		it('rebaixar corretor com carteira é recusado: primeiro a transferência', async () => {
			const gerente = await criar(Papel.GERENTE, 'gerente')
			const corretor = await criar(Papel.CORRETOR, 'corretor')
			await criarCliente({ corretorId: corretor.id.value })

			const { error } = await tryCatchAsync(() =>
				editar.execute(
					{ id: corretor.id.value, papel: Papel.CORRESPONDENTE },
					como(gerente.id.value, Papel.GERENTE),
				),
			)

			expect((error as BaseError).code).toBe('CARTEIRA_NAO_VAZIA')
			expect((await usuarios.findById(corretor.id.value))?.papel).toBe(Papel.CORRETOR)
		})
	})

	/** Task 118, C-10 (D-7): a gerente que carrega carteira tem as mesmas travas de saída do corretor. */
	describe('gerente com carteira (task 118)', () => {
		const carteira = () => testBed.resolve<CarteiraDoCorretor>(CarteiraDoCorretor)

		it('desativar sem destino é recusado, e nada muda', async () => {
			const admin = await criar(Papel.GERENTE, 'admin')
			const gerente = await criar(Papel.GERENTE, 'gerente')
			await criarCliente({ corretorId: gerente.id.value })

			const { error } = await tryCatchAsync(() =>
				desativar.execute({ id: gerente.id.value, ativo: false }, como(admin.id.value, Papel.GERENTE)),
			)

			expect((error as BaseError).code).toBe('CARTEIRA_SEM_DESTINO')
			expect((await usuarios.findById(gerente.id.value))?.ativo).toBe(true)
			expect(await carteira().tamanho(gerente.id.value)).toBe(1)
		})

		it('com destino corretor, a carteira vai e a conta fica inativa', async () => {
			const admin = await criar(Papel.GERENTE, 'admin')
			const gerente = await criar(Papel.GERENTE, 'gerente')
			const destino = await criar(Papel.CORRETOR, 'destino')
			await criarCliente({ corretorId: gerente.id.value })
			await criarCliente({ corretorId: gerente.id.value })

			await desativar.execute(
				{ id: gerente.id.value, ativo: false, destinoId: destino.id.value },
				como(admin.id.value, Papel.GERENTE),
			)

			expect((await usuarios.findById(gerente.id.value))?.ativo).toBe(false)
			expect(await carteira().tamanho(gerente.id.value)).toBe(0)
			expect(await carteira().tamanho(destino.id.value)).toBe(2)
		})

		it('trocar de papel com carteira é CARTEIRA_NAO_VAZIA, para qualquer papel', async () => {
			const admin = await criar(Papel.GERENTE, 'admin')
			const gerente = await criar(Papel.GERENTE, 'gerente')
			await criarCliente({ corretorId: gerente.id.value })

			for (const papel of [Papel.CORRETOR, Papel.CORRESPONDENTE, Papel.FINANCEIRO]) {
				const { error } = await tryCatchAsync(() =>
					editar.execute({ id: gerente.id.value, papel }, como(admin.id.value, Papel.GERENTE)),
				)
				expect((error as BaseError).code).toBe('CARTEIRA_NAO_VAZIA')
			}
			expect((await usuarios.findById(gerente.id.value))?.papel).toBe(Papel.GERENTE)
		})

		it('o corretor com carteira também não vira gerente', async () => {
			const admin = await criar(Papel.GERENTE, 'admin')
			const corretor = await criar(Papel.CORRETOR, 'corretor')
			await criarCliente({ corretorId: corretor.id.value })

			const { error } = await tryCatchAsync(() =>
				editar.execute({ id: corretor.id.value, papel: Papel.GERENTE }, como(admin.id.value, Papel.GERENTE)),
			)

			expect((error as BaseError).code).toBe('CARTEIRA_NAO_VAZIA')
			expect((await usuarios.findById(corretor.id.value))?.papel).toBe(Papel.CORRETOR)
		})

		it('sem carteira, a gerente troca de papel e sai sem destino', async () => {
			const admin = await criar(Papel.GERENTE, 'admin')
			const gerente = await criar(Papel.GERENTE, 'gerente')

			await editar.execute(
				{ id: gerente.id.value, papel: Papel.FINANCEIRO },
				como(admin.id.value, Papel.GERENTE),
			)

			expect((await usuarios.findById(gerente.id.value))?.papel).toBe(Papel.FINANCEIRO)
		})
	})

	/**
	 * Task 106.5, E-11 (C-E13): o correspondente que sai (desativado ou sem o papel) deixa as pré-análises abertas
	 * dele sem correspondente, e a trilha diz de quais clientes. Indisponível não tira: os documentos esperam por ele.
	 */
	describe('as pré-análises do correspondente que sai (task 106.5)', () => {
		const ONTEM = new Date(Date.now() - 86_400_000)
		const comPreAnalises = async () => {
			const gerente = await criar(Papel.GERENTE, 'gerente')
			const corresp = await criar(Papel.CORRESPONDENTE, 'corresp')
			const outro = await criar(Papel.CORRESPONDENTE, 'outro')
			const repo = testBed.resolve<PreAnaliseRepository>(PreAnaliseRepository)
			const abrir = async (dono: string, agora: Date) => {
				const pa = PreAnalise.abrir({ clienteId: (await criarCliente()).id, correspondenteId: dono, agora })
				await repo.save(pa)
				return pa
			}
			const antiga = await abrir(corresp.id.value, ONTEM)
			const nova = await abrir(corresp.id.value, new Date())
			const encerrada = await abrir(corresp.id.value, ONTEM)
			encerrada.encerrar(new Date())
			await repo.save(encerrada)
			const deOutro = await abrir(outro.id.value, ONTEM)
			const dono = async (pa: PreAnalise) => (await repo.findDoCliente(pa.clienteId.value))?.correspondenteId
			return { gerente, corresp, repo, antiga, nova, encerrada, deOutro, dono }
		}

		it('desativar deixa as abertas dele órfãs, e a trilha lista os clientes', async () => {
			const c = await comPreAnalises()

			await desativar.execute(
				{ id: c.corresp.id.value, ativo: false },
				como(c.gerente.id.value, Papel.GERENTE),
			)

			expect(await c.dono(c.antiga)).toBeNull()
			expect(await c.dono(c.nova)).toBeNull()
			expect((await c.repo.findDoCliente(c.antiga.clienteId.value))?.aberta).toBe(true)
			expect(await c.dono(c.encerrada)).toBe(c.corresp.id.value)
			expect(await c.dono(c.deOutro)).not.toBeNull()
			expect((await eventosDe('desativar_usuario'))[0]?.dados).toEqual({
				ativo: false,
				preAnalisesOrfas: [c.antiga.clienteId.value, c.nova.clienteId.value],
			})
		})

		it('tirar o papel de correspondente deixa as abertas dele órfãs, e a trilha lista os clientes', async () => {
			const c = await comPreAnalises()

			await editar.execute(
				{ id: c.corresp.id.value, papel: Papel.CORRETOR },
				como(c.gerente.id.value, Papel.GERENTE),
			)

			expect(await c.dono(c.antiga)).toBeNull()
			expect(await c.dono(c.nova)).toBeNull()
			expect(await c.dono(c.deOutro)).not.toBeNull()
			expect((await eventosDe('editar_permissoes'))[0]?.dados).toEqual({
				de: Papel.CORRESPONDENTE,
				para: Papel.CORRETOR,
				preAnalisesOrfas: [c.antiga.clienteId.value, c.nova.clienteId.value],
			})
		})

		it('indisponível segue com as pré-análises dele; sem nenhuma, a trilha não ganha a chave', async () => {
			const c = await comPreAnalises()
			const semNenhuma = await criar(Papel.CORRESPONDENTE, 'sem')

			await testBed
				.resolve<DefinirDisponibilidade>(DefinirDisponibilidade)
				.execute({ id: c.corresp.id.value, disponivel: false }, como(c.gerente.id.value, Papel.GERENTE))
			await desativar.execute(
				{ id: semNenhuma.id.value, ativo: false },
				como(c.gerente.id.value, Papel.GERENTE),
			)

			expect(await c.dono(c.antiga)).toBe(c.corresp.id.value)
			expect(await c.dono(c.nova)).toBe(c.corresp.id.value)
			expect((await eventosDe('desativar_usuario'))[0]?.dados).toEqual({ ativo: false })
		})
	})
})
