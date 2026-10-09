import { describe, expect, it } from 'bun:test'
import { DadosDoCorretor } from '@equipe/objects'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { Usuario } from './Usuario'

const ID = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'

const novo = (papel: Papel) =>
	Usuario.create({ id: ID, nome: 'Fulano', email: 'fulano@dwimoveisjp.com.br', papel })

describe('Usuario', () => {
	it('nasce ativo', () => {
		expect(novo(Papel.CORRETOR).ativo).toBe(true)
	})

	it('emite código só para o corretor', () => {
		expect(novo(Papel.CORRETOR).codigoCorretor).not.toBeNull()
		expect(novo(Papel.CORRESPONDENTE).codigoCorretor).toBeNull()
		expect(novo(Papel.GERENTE).codigoCorretor).toBeNull()
	})

	it('o código sobrevive a desativar: desativar não libera o código para outra pessoa', () => {
		const corretor = novo(Papel.CORRETOR)
		const emitido = corretor.codigoCorretor?.value

		corretor.desativar()

		expect(corretor.ativo).toBe(false)
		expect(corretor.codigoCorretor?.value).toBe(emitido)
	})

	it('o código sobrevive a trocar de papel: link impresso não pode quebrar', () => {
		const corretor = novo(Papel.CORRETOR)
		const emitido = corretor.codigoCorretor?.value

		corretor.trocarPapel(Papel.GERENTE)

		expect(corretor.papel).toBe(Papel.GERENTE)
		expect(corretor.codigoCorretor?.value).toBe(emitido)
	})

	it('não emite código para quem virou corretor depois, e o histórico não inventa um', () => {
		const correspondente = novo(Papel.CORRESPONDENTE)

		correspondente.trocarPapel(Papel.CORRETOR)

		expect(correspondente.codigoCorretor).toBeNull()
	})

	it('reativar devolve o acesso sem tocar no resto', () => {
		const corretor = novo(Papel.CORRETOR)
		corretor.desativar()

		corretor.reativar()

		expect(corretor.ativo).toBe(true)
	})

	it('o correspondente entra no rodízio ao nascer', () => {
		expect(novo(Papel.CORRESPONDENTE).disponivel).toBe(true)
	})

	it('o correspondente sai e volta do rodízio', () => {
		const correspondente = novo(Papel.CORRESPONDENTE)

		correspondente.definirDisponibilidade(false)
		expect(correspondente.disponivel).toBe(false)

		correspondente.definirDisponibilidade(true)
		expect(correspondente.disponivel).toBe(true)
	})

	it('disponibilidade de quem não é correspondente é engano, e recusar mostra o engano', async () => {
		const corretor = novo(Papel.CORRETOR)

		const { error } = await tryCatchAsync(async () => corretor.definirDisponibilidade(false))

		expect((error as BaseError).code).toBe('DISPONIBILIDADE_NAO_SE_APLICA')
	})

	/**
	 * A migration 0036 deixa a conta inativa `ADMIN_IMOVEIS` como estava. Reativá-la daria uma
	 * conta "ativa" que não entra no Hub: o papel não existe mais. Primeiro um papel atual.
	 */
	it('não reativa quem ficou com papel que o Hub não tem mais', () => {
		const antiga = novo('ADMIN_IMOVEIS' as Papel)
		antiga.desativar()

		expect(() => antiga.reativar()).toThrow('PAPEL_SEM_USO')
		expect(antiga.ativo).toBe(false)

		antiga.trocarPapel(Papel.CORRETOR)
		antiga.reativar()
		expect(antiga.ativo).toBe(true)
	})

	it('o corretor nasce com o CRECI, o WhatsApp e o CPF do convite', () => {
		const dados = new DadosDoCorretor({ creci: '12345-F', whatsapp: '83999124477', cpf: '52998224725' })

		const corretor = Usuario.create({
			id: ID,
			nome: 'Fulano',
			email: 'fulano@dwimoveisjp.com.br',
			papel: Papel.CORRETOR,
			dadosDoCorretor: dados,
		})

		expect(corretor.dadosDoCorretor?.equals(dados)).toBe(true)
	})

	it('trocar de papel não apaga os dados do corretor: quem volta a corretor não refaz o convite', () => {
		const dados = new DadosDoCorretor({ creci: '12345-F', whatsapp: '83999124477', cpf: '52998224725' })
		const corretor = Usuario.create({
			id: ID,
			nome: 'Fulano',
			email: 'fulano@dwimoveisjp.com.br',
			papel: Papel.CORRETOR,
			dadosDoCorretor: dados,
		})

		corretor.trocarPapel(Papel.GERENTE)
		expect(corretor.dadosDoCorretor?.equals(dados)).toBe(true)

		corretor.trocarPapel(Papel.CORRETOR)
		expect(corretor.dadosDoCorretor?.equals(dados)).toBe(true)
	})

	/** Corretor de antes da 0051 e quem vira corretor pela troca de papel ficam sem os dados. */
	it('sem os dados, o usuário nasce e volta do banco com eles nulos', () => {
		expect(novo(Papel.CORRETOR).dadosDoCorretor).toBeNull()
		expect(
			Usuario.restore({
				id: ID,
				nome: 'Fulano',
				email: 'fulano@dwimoveisjp.com.br',
				papel: Papel.CORRETOR,
				codigoCorretor: null,
				ativo: true,
				disponivel: true,
			}).dadosDoCorretor,
		).toBeNull()
	})

	it('restore revalida o que vem do banco em vez de confiar na linha', async () => {
		const { error } = await tryCatchAsync(async () =>
			Usuario.restore({
				id: ID,
				nome: 'Fulano',
				email: 'fulano@dwimoveisjp.com.br',
				papel: Papel.CORRETOR,
				codigoCorretor: 'A0B3C4',
				ativo: true,
				disponivel: true,
			}),
		)

		expect((error as BaseError).code).toBe('CODIGO_CORRETOR_INVALIDO')
	})

	/** Task 92 (reunião de 08/10): todo papel tem WhatsApp, informado no aceite ou no perfil. */
	describe('WhatsApp', () => {
		it('nasce com o WhatsApp informado, em qualquer papel', () => {
			const correspondente = Usuario.create({
				id: ID,
				nome: 'Fulana',
				email: 'fulana@dwimoveisjp.com.br',
				papel: Papel.CORRESPONDENTE,
				whatsapp: '83999124477',
			})

			expect(correspondente.whatsapp).toBe('83999124477')
			expect(correspondente.dadosDoCorretor).toBeNull()
		})

		it('o corretor nasce com o WhatsApp dos dados dele', () => {
			const corretor = Usuario.create({
				id: ID,
				nome: 'Fulano',
				email: 'fulano@dwimoveisjp.com.br',
				papel: Papel.CORRETOR,
				dadosDoCorretor: new DadosDoCorretor({
					creci: '12345-F',
					whatsapp: '83988887777',
					cpf: '52998224725',
				}),
			})

			expect(corretor.whatsapp).toBe('83988887777')
		})

		it('quem entrou sem WhatsApp define depois, só dígitos', () => {
			const gerente = novo(Papel.GERENTE)
			expect(gerente.whatsapp).toBeNull()

			gerente.definirWhatsapp('(83) 9 9912-4477')

			expect(gerente.whatsapp).toBe('83999124477')
		})

		it('no corretor, trocar o WhatsApp troca o dos dados dele também', () => {
			const corretor = Usuario.create({
				id: ID,
				nome: 'Fulano',
				email: 'fulano@dwimoveisjp.com.br',
				papel: Papel.CORRETOR,
				dadosDoCorretor: new DadosDoCorretor({
					creci: '12345-F',
					whatsapp: '83988887777',
					cpf: '52998224725',
				}),
			})

			corretor.definirWhatsapp('83999124477')

			expect(corretor.whatsapp).toBe('83999124477')
			expect(corretor.dadosDoCorretor?.value).toEqual({
				creci: '12345-F',
				whatsapp: '83999124477',
				cpf: '52998224725',
			})
		})

		it('recusa número sem DDD', async () => {
			const { error } = await tryCatchAsync(async () => novo(Papel.GERENTE).definirWhatsapp('99912447'))

			expect((error as BaseError).code).toBe('WHATSAPP_INVALIDO')
		})
	})
})
