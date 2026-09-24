import { describe, expect, it } from 'bun:test'
import {
	mascararCpf,
	mascararTelefone,
	resultadoDoCredito,
	somenteDigitos,
	validarCadastro,
} from './cadastroDeCliente'

const valido = {
	nome: 'Ana Paula Santos',
	cpf: '529.982.247-25',
	telefone: '(83) 9 9912-4477',
	email: 'ana.paula.santos@gmail.com',
	corretorId: 'marina',
	consentimento: true,
}

describe('cadastro de cliente · validação da A14.2', () => {
	it('cadastro completo não tem pendência', () => {
		expect(validarCadastro(valido)).toEqual({})
	})

	it('CPF com um dígito a menos: as mensagens do pen', () => {
		expect(validarCadastro({ ...valido, cpf: '529.982.247-2' }).cpf).toEqual({
			mensagem: 'CPF incompleto. Confira os 11 dígitos.',
			pendencia: 'Faltou um dígito',
		})
	})

	it('CPF com os 11 dígitos mas dígito verificador errado', () => {
		expect(validarCadastro({ ...valido, cpf: '529.982.247-26' }).cpf?.pendencia).toBe('Dígitos não conferem')
		expect(validarCadastro({ ...valido, cpf: '111.111.111-11' }).cpf?.pendencia).toBe('Dígitos não conferem')
	})

	it('e-mail sem domínio: as mensagens do pen', () => {
		expect(validarCadastro({ ...valido, email: 'ana.paula.santos@gmail' }).email).toEqual({
			mensagem: 'Falta o domínio depois do @.',
			pendencia: 'Endereço sem domínio',
		})
	})

	it('e-mail sem @', () => {
		expect(validarCadastro({ ...valido, email: 'ana.paula' }).email?.pendencia).toBe('Endereço sem @')
	})

	it('telefone sem DDD', () => {
		expect(validarCadastro({ ...valido, telefone: '9 9912-4477' }).telefone?.pendencia).toBe('Faltam dígitos')
	})

	it('todos os campos são obrigatórios, corretor e consentimento incluídos', () => {
		const vazio = {
			nome: '  ',
			cpf: '',
			telefone: '',
			email: '',
			corretorId: '',
			consentimento: false,
		}
		expect(Object.keys(validarCadastro(vazio)).sort()).toEqual([
			'consentimento',
			'corretorId',
			'cpf',
			'email',
			'nome',
			'telefone',
		])
	})

	it('a ordem das pendências é a dos campos no pen', () => {
		expect(Object.keys(validarCadastro({ ...valido, email: 'x', cpf: '1' }))).toEqual(['cpf', 'email'])
	})

	it('o consentimento é a última pendência, como é a última linha do formulário', () => {
		expect(Object.keys(validarCadastro({ ...valido, cpf: '1', consentimento: false }))).toEqual([
			'cpf',
			'consentimento',
		])
	})
})

describe('cadastro de cliente · consentimento da consulta de crédito', () => {
	it('sem a confirmação, a mensagem do campo e a linha de Pendências', () => {
		expect(validarCadastro({ ...valido, consentimento: false }).consentimento).toEqual({
			mensagem: 'Confirme que a pessoa autorizou a consulta do CPF.',
			pendencia: 'Falta confirmar',
		})
	})

	it('com a confirmação, nada pendente', () => {
		expect(validarCadastro(valido).consentimento).toBeUndefined()
	})

	it('o corretor não escolhe responsável, então o campo não é cobrado dele', () => {
		expect(validarCadastro({ ...valido, corretorId: '' }, 'corretor')).toEqual({})
	})

	it('do administrador o corretor responsável continua sendo cobrado', () => {
		expect(validarCadastro({ ...valido, corretorId: '' }, 'admin').corretorId?.pendencia).toBe('Sem corretor')
	})

	it('o consentimento é cobrado do corretor também', () => {
		expect(
			validarCadastro({ ...valido, corretorId: '', consentimento: false }, 'corretor').consentimento
				?.pendencia,
		).toBe('Falta confirmar')
	})
})

describe('cadastro de cliente · o que a consulta de crédito devolveu', () => {
	it('os três resultados da API viram os três desfechos da tela', () => {
		expect(resultadoDoCredito({ credito: { resultado: 'LIBERADO' } })).toBe('LIBERADO')
		expect(resultadoDoCredito({ credito: { resultado: 'BLOQUEADO' } })).toBe('BLOQUEADO')
		expect(resultadoDoCredito({ credito: { resultado: 'FALHOU' } })).toBe('SEM_RESPOSTA')
	})

	it('resposta sem o campo é sem resposta, não liberado', () => {
		expect(resultadoDoCredito({})).toBe('SEM_RESPOSTA')
		expect(resultadoDoCredito({ credito: null })).toBe('SEM_RESPOSTA')
	})

	it('resultado que a tela não conhece também é sem resposta', () => {
		expect(resultadoDoCredito({ credito: { resultado: 'INVENTADO' } })).toBe('SEM_RESPOSTA')
	})
})

describe('cadastro de cliente · máscaras', () => {
	it('CPF vai ganhando pontos e traço enquanto se digita', () => {
		expect(mascararCpf('529')).toBe('529')
		expect(mascararCpf('5299822')).toBe('529.982.2')
		expect(mascararCpf('52998224725')).toBe('529.982.247-25')
		expect(mascararCpf('529.982.247-259999')).toBe('529.982.247-25')
	})

	it('telefone no formato do pen: (83) 9 9912-4477, e fixo com 10 dígitos', () => {
		expect(mascararTelefone('83999124477')).toBe('(83) 9 9912-4477')
		expect(mascararTelefone('8332124477')).toBe('(83) 3212-4477')
		expect(mascararTelefone('83')).toBe('(83')
	})

	it('somenteDigitos tira a máscara', () => {
		expect(somenteDigitos('(83) 9 9912-4477')).toBe('83999124477')
	})
})
