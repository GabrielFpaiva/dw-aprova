import { describe, expect, it } from 'bun:test'
import { EstadoCivil, TipoRenda } from '@cliente/enums'
import { RendaDeclarada } from '@cliente/objects'
import { BaseError } from '@shared/types/BaseError'
import { Cliente } from './Cliente'

const CPF_VALIDO = '52998224725'
const CORRETOR_ID = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const OUTRO_CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'

describe('Cliente', () => {
	describe('create', () => {
		it('nasce só com o CPF, porque é só isso que o app sabe na primeira tela', () => {
			const cliente = Cliente.create({ cpf: CPF_VALIDO })

			expect(cliente.cpf.value).toBe(CPF_VALIDO)
			expect(cliente.nome).toBeNull()
			expect(cliente.email).toBeNull()
			expect(cliente.telefone).toBeNull()
		})

		it('aceita CPF com máscara e guarda só os dígitos', () => {
			expect(Cliente.create({ cpf: '529.982.247-25' }).cpf.value).toBe(CPF_VALIDO)
		})

		it('recusa CPF inválido', () => {
			expect(() => Cliente.create({ cpf: '11111111111' })).toThrow(BaseError)
		})

		it('nasce sem corretor quando o link não traz código', () => {
			expect(Cliente.create({ cpf: CPF_VALIDO }).corretorId).toBeNull()
		})

		it('nasce na carteira do corretor quando o link traz código', () => {
			expect(Cliente.create({ cpf: CPF_VALIDO, corretorId: CORRETOR_ID }).corretorId?.value).toBe(CORRETOR_ID)
		})
	})

	describe('informarDados', () => {
		it('preenche o que chegou e preserva o que não chegou', () => {
			const cliente = Cliente.create({ cpf: CPF_VALIDO })

			cliente.informarDados({ nome: 'Maria Souza' })
			cliente.informarDados({ telefone: '83999990000' })

			expect(cliente.nome).toBe('Maria Souza')
			expect(cliente.telefone).toBe('83999990000')
			expect(cliente.email).toBeNull()
		})
	})

	describe('atribuirCorretor', () => {
		it('atribui quando a carteira está vazia', () => {
			const cliente = Cliente.create({ cpf: CPF_VALIDO })
			cliente.atribuirCorretor(CORRETOR_ID)
			expect(cliente.corretorId?.value).toBe(CORRETOR_ID)
		})

		it('recusa trocar o dono, porque isso é redistribuição e é ação de administrador', () => {
			const cliente = Cliente.create({ cpf: CPF_VALIDO, corretorId: CORRETOR_ID })

			let capturado: unknown
			try {
				cliente.atribuirCorretor(OUTRO_CORRETOR)
			} catch (error) {
				capturado = error
			}

			expect((capturado as BaseError).code).toBe('CLIENTE_JA_TEM_CORRETOR')
			expect(cliente.corretorId?.value).toBe(CORRETOR_ID)
		})
	})

	describe('corrigirDados', () => {
		const comDados = () =>
			Cliente.restore({
				id: '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731',
				cpf: CPF_VALIDO,
				nome: 'Ana Paula',
				email: 'ana@dw.com',
				telefone: '83999990000',
				corretorId: null,
			})

		it('devolve só os campos que mudaram de fato', () => {
			const cliente = comDados()

			expect(cliente.corrigirDados({ email: 'ana@dw.com' })).toEqual([])
			expect(
				cliente.corrigirDados({ nome: 'Ana Paula Santos', endereco: 'Rua das Trincheiras, 100' }),
			).toEqual(['nome', 'endereco'])
			expect(cliente.nome).toBe('Ana Paula Santos')
			expect(cliente.endereco).toBe('Rua das Trincheiras, 100')
			expect(cliente.email).toBe('ana@dw.com')
		})

		it('restaura o endereço guardado, e nasce sem', () => {
			expect(Cliente.create({ cpf: CPF_VALIDO }).endereco).toBeNull()
			expect(Cliente.restore({ ...comDados().props(), endereco: 'Rua A, 1' }).endereco).toBe('Rua A, 1')
		})
	})
})

describe('renda declarada', () => {
	it('nasce sem renda', () => {
		expect(Cliente.create({ cpf: CPF_VALIDO }).renda).toBeNull()
	})

	it('declara e devolve de e para, também na troca', () => {
		const c = Cliente.create({ cpf: CPF_VALIDO })
		expect(c.declararRenda(RendaDeclarada.criar({ tipo: TipoRenda.FORMAL }))).toEqual({
			de: null,
			para: { tipo: TipoRenda.FORMAL, valorMensalCentavos: null },
		})
		const troca = c.declararRenda(
			RendaDeclarada.criar({ tipo: TipoRenda.INFORMAL, valorMensalCentavos: 180000 }),
		)
		expect(troca.de).toEqual({ tipo: TipoRenda.FORMAL, valorMensalCentavos: null })
		expect(c.renda?.props()).toEqual({ tipo: TipoRenda.INFORMAL, valorMensalCentavos: 180000 })
		expect(c.props().renda).toEqual({ tipo: TipoRenda.INFORMAL, valorMensalCentavos: 180000 })
	})

	it('restaura com e sem renda', () => {
		const base = Cliente.create({ cpf: CPF_VALIDO }).props()
		expect(Cliente.restore({ ...base, renda: null }).renda).toBeNull()
		expect(
			Cliente.restore({ ...base, renda: { tipo: TipoRenda.FORMAL_E_INFORMAL, valorMensalCentavos: 1 } }).renda
				?.tipo,
		).toBe(TipoRenda.FORMAL_E_INFORMAL)
	})
})

describe('estado civil declarado', () => {
	it('nasce sem estado civil', () => {
		const c = Cliente.create({ cpf: CPF_VALIDO })
		expect(c.estadoCivil).toBeNull()
		expect(c.props().estadoCivil).toBeNull()
	})

	it('declara e devolve de e para, também na troca', () => {
		const c = Cliente.create({ cpf: CPF_VALIDO })
		expect(c.declararEstadoCivil(EstadoCivil.SOLTEIRO)).toEqual({ de: null, para: EstadoCivil.SOLTEIRO })
		expect(c.declararEstadoCivil(EstadoCivil.CASADO)).toEqual({
			de: EstadoCivil.SOLTEIRO,
			para: EstadoCivil.CASADO,
		})
		expect(c.estadoCivil).toBe(EstadoCivil.CASADO)
		expect(c.props().estadoCivil).toBe(EstadoCivil.CASADO)
	})

	it('restaura com e sem estado civil, e sem o campo (cliente de antes da task 57)', () => {
		const { estadoCivil: _, ...base } = Cliente.create({ cpf: CPF_VALIDO }).props()
		expect(Cliente.restore(base).estadoCivil).toBeNull()
		expect(Cliente.restore({ ...base, estadoCivil: null }).estadoCivil).toBeNull()
		expect(Cliente.restore({ ...base, estadoCivil: EstadoCivil.UNIAO_ESTAVEL }).estadoCivil).toBe(
			EstadoCivil.UNIAO_ESTAVEL,
		)
	})
})

/** Task 84 (reunião de 08/10): "É o seu primeiro imóvel?", declarado no cadastro. Só registra. */
describe('primeiro imóvel declarado', () => {
	it('nasce sem a resposta', () => {
		const c = Cliente.create({ cpf: CPF_VALIDO })
		expect(c.primeiroImovel).toBeNull()
		expect(c.props().primeiroImovel).toBeNull()
	})

	it('declara e devolve de e para, também na troca', () => {
		const c = Cliente.create({ cpf: CPF_VALIDO })
		expect(c.declararPrimeiroImovel(true)).toEqual({ de: null, para: true })
		expect(c.declararPrimeiroImovel(false)).toEqual({ de: true, para: false })
		expect(c.primeiroImovel).toBe(false)
		expect(c.props().primeiroImovel).toBe(false)
	})

	it('restaura com sim, com não, com nulo e sem o campo (cliente de antes da task 84)', () => {
		const { primeiroImovel: _, ...base } = Cliente.create({ cpf: CPF_VALIDO }).props()
		expect(Cliente.restore(base).primeiroImovel).toBeNull()
		expect(Cliente.restore({ ...base, primeiroImovel: null }).primeiroImovel).toBeNull()
		expect(Cliente.restore({ ...base, primeiroImovel: true }).primeiroImovel).toBe(true)
		expect(Cliente.restore({ ...base, primeiroImovel: false }).primeiroImovel).toBe(false)
	})
})
