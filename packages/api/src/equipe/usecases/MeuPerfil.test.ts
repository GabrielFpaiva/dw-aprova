import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Usuario } from '@equipe/entities'
import { DadosDoCorretor } from '@equipe/objects'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { UsuarioRepository } from '@equipe/repositories'
import { DefinirMeuWhatsapp, MeuPerfil } from '@equipe/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { eventosDe, semearContaDeAcesso, TABELAS, TestBed } from '@test/support'

const como = (id: string, papel: Papel): { usuario: AuthenticatedUser } => ({
	usuario: { id, email: 'quem@dwimoveisjp.com.br', papel },
})

describe('MeuPerfil', () => {
	let testBed: TestBed
	let usuarios: UsuarioRepository
	let meuPerfil: MeuPerfil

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
		meuPerfil = testBed.resolve(MeuPerfil)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('devolve nome, papel e situação de quem está chamando, sem papel exigido', async () => {
		const correspondente = await criar(Papel.CORRESPONDENTE, 'corresp')

		const perfil = await meuPerfil.execute({}, como(correspondente.id.value, Papel.CORRESPONDENTE))

		expect(perfil).toEqual({
			id: correspondente.id.value,
			nome: 'Pessoa corresp',
			email: correspondente.email,
			papel: Papel.CORRESPONDENTE,
			ativo: true,
			whatsapp: null,
			creci: null,
			cpf: null,
			podeAtuarComoCorretor: false,
			noModoCorretor: false,
		})
	})

	/** Task 124: os dados profissionais, só de leitura. O CPF completo nunca sai daqui. */
	describe('dados profissionais', () => {
		const CPF = '52998224725'

		const corretorComDados = async (): Promise<Usuario> => {
			const id = randomUUID()
			await semearContaDeAcesso(id)
			const corretor = Usuario.create({
				id,
				nome: 'Corretor com dados',
				email: `creci-${id.slice(0, 8)}@dwimoveisjp.com.br`,
				papel: Papel.CORRETOR,
				dadosDoCorretor: new DadosDoCorretor({ creci: '12345-F', whatsapp: '83999124477', cpf: CPF }),
			})
			await usuarios.insert(corretor)
			return corretor
		}

		it('o corretor vê o CRECI e o CPF mascarado, nunca o completo', async () => {
			const corretor = await corretorComDados()

			const perfil = await meuPerfil.execute({}, como(corretor.id.value, Papel.CORRETOR))

			expect(perfil).toMatchObject({ creci: '12345-F', cpf: '***.982.247-**' })
			expect(JSON.stringify(perfil)).not.toContain(CPF)
		})

		it('o corretor de antes dos dados (0051) vem com os dois nulos', async () => {
			const corretor = await criar(Papel.CORRETOR, 'antigo')

			const perfil = await meuPerfil.execute({}, como(corretor.id.value, Papel.CORRETOR))

			expect(perfil).toMatchObject({ creci: null, cpf: null })
		})

		it('quem deixou de ser corretor guarda os dados no banco, mas o perfil não os mostra', async () => {
			const promovido = await corretorComDados()
			promovido.trocarPapel(Papel.GERENTE)
			await usuarios.save(promovido)

			const fora = await meuPerfil.execute({}, como(promovido.id.value, Papel.GERENTE))
			const noModo = await meuPerfil.execute(
				{},
				{ usuario: { ...como(promovido.id.value, Papel.CORRETOR).usuario, papelReal: Papel.GERENTE } },
			)

			expect(fora).toMatchObject({ creci: null, cpf: null })
			expect(noModo).toMatchObject({ creci: null, cpf: null })
		})
	})

	/** Task 118, passo 3 (C-3): o site escolhe tela, navbar e guarda pelo `papel` daqui. */
	it('a gerente pode atuar como corretor; no modo, o papel é o do modo', async () => {
		const gerente = await criar(Papel.GERENTE, 'gerente')

		const fora = await meuPerfil.execute({}, como(gerente.id.value, Papel.GERENTE))
		expect(fora).toMatchObject({ papel: Papel.GERENTE, podeAtuarComoCorretor: true, noModoCorretor: false })

		const noModo = await meuPerfil.execute(
			{},
			{ usuario: { ...como(gerente.id.value, Papel.CORRETOR).usuario, papelReal: Papel.GERENTE } },
		)
		expect(noModo).toMatchObject({ papel: Papel.CORRETOR, podeAtuarComoCorretor: true, noModoCorretor: true })
	})

	it('o corretor não pode atuar como corretor de outro modo', async () => {
		const corretor = await criar(Papel.CORRETOR, 'corretor')

		const perfil = await meuPerfil.execute({}, como(corretor.id.value, Papel.CORRETOR))

		expect(perfil).toMatchObject({
			papel: Papel.CORRETOR,
			podeAtuarComoCorretor: false,
			noModoCorretor: false,
		})
	})

	it('cada papel interno pode chamar por si mesmo', async () => {
		const admin = await criar(Papel.GERENTE, 'admin')

		const perfil = await meuPerfil.execute({}, como(admin.id.value, Papel.GERENTE))

		expect(perfil.papel).toBe(Papel.GERENTE)
	})

	it('o financeiro também se lê: é papel interno, ainda que fora do convite (task 68)', async () => {
		const financeiro = await criar(Papel.FINANCEIRO, 'financeiro')

		const perfil = await meuPerfil.execute({}, como(financeiro.id.value, Papel.FINANCEIRO))

		expect(perfil.papel).toBe(Papel.FINANCEIRO)
	})

	it('ignora qualquer entrada — só o usuário do contexto decide quem é "eu"', async () => {
		const eu = await criar(Papel.CORRETOR, 'eu')
		const outro = await criar(Papel.CORRETOR, 'outro')

		// biome-ignore lint/suspicious/noExplicitAny: prova que um `id` na entrada não desvia a consulta
		const perfil = await meuPerfil.execute({ id: outro.id.value } as any, como(eu.id.value, Papel.CORRETOR))

		expect(perfil.id).toBe(eu.id.value)
	})

	it('recusa quem o token aponta mas o banco não tem mais', async () => {
		const { error } = await tryCatchAsync(() => meuPerfil.execute({}, como(randomUUID(), Papel.CORRETOR)))

		expect((error as BaseError).code).toBe('USUARIO_NAO_ENCONTRADO')
	})

	/** Task 92 (reunião de 08/10): quem já tinha conta informa o WhatsApp no perfil, sem obrigar. */
	describe('WhatsApp no perfil', () => {
		let definir: DefinirMeuWhatsapp

		beforeEach(() => {
			definir = testBed.resolve(DefinirMeuWhatsapp)
		})

		it('define o próprio WhatsApp, e o perfil o devolve', async () => {
			const correspondente = await criar(Papel.CORRESPONDENTE, 'corresp')
			const ctx = como(correspondente.id.value, Papel.CORRESPONDENTE)

			const { whatsapp } = await definir.execute({ whatsapp: '(83) 9 9912-4477' }, ctx)

			expect(whatsapp).toBe('83999124477')
			expect((await meuPerfil.execute({}, ctx)).whatsapp).toBe('83999124477')
		})

		it('vale para todo papel interno', async () => {
			for (const papel of [Papel.CORRETOR, Papel.GERENTE, Papel.FINANCEIRO]) {
				const pessoa = await criar(papel, papel.toLowerCase())

				const { whatsapp } = await definir.execute({ whatsapp: '83988887777' }, como(pessoa.id.value, papel))

				expect(whatsapp).toBe('83988887777')
			}
		})

		it('ignora um id na entrada: só muda o de quem está chamando', async () => {
			const eu = await criar(Papel.CORRETOR, 'eu')
			const outro = await criar(Papel.CORRETOR, 'outro')

			// biome-ignore lint/suspicious/noExplicitAny: prova que um `id` na entrada não desvia a escrita
			await definir.execute(
				{ id: outro.id.value, whatsapp: '83988887777' } as any,
				como(eu.id.value, Papel.CORRETOR),
			)

			expect((await usuarios.findById(eu.id.value))?.whatsapp).toBe('83988887777')
			expect((await usuarios.findById(outro.id.value))?.whatsapp).toBeNull()
		})

		it('recusa número sem DDD', async () => {
			const eu = await criar(Papel.GERENTE, 'eu')

			const { error } = await tryCatchAsync(() =>
				definir.execute({ whatsapp: '9912-4477' }, como(eu.id.value, Papel.GERENTE)),
			)

			expect((error as Error).name).toBe('ZodError')
		})

		it('deixa o evento sem o número', async () => {
			const eu = await criar(Papel.GERENTE, 'eu')

			await definir.execute({ whatsapp: '83988887777' }, como(eu.id.value, Papel.GERENTE))

			const [evento] = await eventosDe('definir_meu_whatsapp')
			expect(evento).toMatchObject({ entidade: 'usuario', entidadeId: eu.id.value, clienteId: null })
			expect(JSON.stringify(evento)).not.toContain('83988887777')
		})

		/** Task 118, passo 3 (C-7, D-3): no modo corretor, a auditoria grava o papel em que ela agiu, com o id dela. */
		it('no modo corretor, o evento leva o papel do modo e o id da gerente', async () => {
			const gerente = await criar(Papel.GERENTE, 'gerente')

			await definir.execute(
				{ whatsapp: '83988887777' },
				{ usuario: { ...como(gerente.id.value, Papel.CORRETOR).usuario, papelReal: Papel.GERENTE } },
			)

			const [evento] = await eventosDe('definir_meu_whatsapp')
			expect(evento).toMatchObject({ autorId: gerente.id.value, autorPapel: Papel.CORRETOR })
		})
	})
})
