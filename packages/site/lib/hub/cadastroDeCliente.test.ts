import { describe, expect, it } from 'bun:test'
import { mascararCpf, mascararTelefone, somenteDigitos, validarCadastro } from './cadastroDeCliente'

const valido = {
	nome: 'Ana Paula Santos',
	cpf: '529.982.247-25',
	telefone: '(83) 9 9912-4477',
	email: 'ana.paula.santos@gmail.com',
	corretorId: 'marina',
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

	it('todos os campos são obrigatórios, corretor incluído', () => {
		const vazio = { nome: '  ', cpf: '', telefone: '', email: '', corretorId: '' }
		expect(Object.keys(validarCadastro(vazio)).sort()).toEqual([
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
