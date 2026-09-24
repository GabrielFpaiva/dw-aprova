import { describe, expect, it } from 'bun:test'
import {
	CPF_DE_OUTRA_CARTEIRA,
	cartaoDaCarteira,
	corpoDoCadastro,
	cpfRepetido,
	mascararCpf,
	mascararTelefone,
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

	it('todos os campos são obrigatórios, corretor incluído', () => {
		const vazio = { nome: '  ', cpf: '', telefone: '', email: '', corretorId: '', consentimento: false }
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

	it('sem a confirmação de consentimento: a pendência do pen, depois dos campos', () => {
		const erros = validarCadastro({ ...valido, cpf: '1', email: 'x', consentimento: false })
		expect(Object.keys(erros)).toEqual(['cpf', 'email', 'consentimento'])
		expect(erros.consentimento?.pendencia).toBe('Falta confirmar')
	})

	it('o corretor não escolhe responsável: cadastra na própria carteira', () => {
		expect(validarCadastro({ ...valido, corretorId: '' }, 'CORRETOR')).toEqual({})
	})
})

describe('cadastro de cliente · o corpo do POST /clientes', () => {
	it('sem máscara, com o consentimento e o corretor escolhido pelo administrador', () => {
		expect(corpoDoCadastro(valido, 'ADMIN_GERAL')).toEqual({
			nome: 'Ana Paula Santos',
			cpf: '52998224725',
			telefone: '83999124477',
			email: 'ana.paula.santos@gmail.com',
			corretorId: 'marina',
			consentimento: true,
		})
	})

	/** A API recusa corretor de outra carteira (`CORRETOR_DE_OUTRA_CARTEIRA`) e pega o dele do login. */
	it('o corretor não manda corretorId', () => {
		expect(corpoDoCadastro({ ...valido, corretorId: 'marina' }, 'CORRETOR')).not.toHaveProperty('corretorId')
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

describe('cadastro de cliente · CPF já cadastrado (A14.1)', () => {
	it('da carteira de quem cadastra: abre o cliente pelo id que veio no 409', () => {
		expect(cpfRepetido('CLIENTE_JA_CADASTRADO', { clienteId: 'c1' })).toEqual({
			tipo: 'na-carteira',
			clienteId: 'c1',
		})
	})

	it('de outro corretor: o texto da spec, sem dado nenhum', () => {
		expect(cpfRepetido('CLIENTE_FORA_DA_CARTEIRA', {})).toEqual({ tipo: 'fora-da-carteira' })
		expect(CPF_DE_OUTRA_CARTEIRA.mensagem).toBe('CPF já cadastrado com outro corretor.')
	})

	/** A API de antes da fase 1C, se o site subir primeiro: o 409 vem sem id. */
	it('409 sem id: a tela não tem o que abrir', () => {
		expect(cpfRepetido('CLIENTE_JA_CADASTRADO', {})).toEqual({ tipo: 'sem-id' })
		expect(cpfRepetido('CLIENTE_JA_CADASTRADO', { clienteId: 42 })).toEqual({ tipo: 'sem-id' })
	})

	it('outro código não é CPF repetido', () => {
		expect(cpfRepetido('CORRETOR_INVALIDO', {})).toBeNull()
		expect(cpfRepetido(null, {})).toBeNull()
	})
})

describe('cadastro de cliente · o cartão do CPF que já está na carteira do corretor (B14)', () => {
	const daCarteira = {
		id: 'c1',
		nome: 'Ana Paula Santos',
		cpf: '312.884.705-19',
		unidade: 'Torre A · 104',
		correspondente: null,
		atualizadoEm: new Date('2026-03-04T12:00:00'),
		etapa: 'NEGOCIACAO_INICIADA' as const,
		telefone: null,
	}

	it('diz que é da carteira dele e mostra a última atualização, não um cadastro que ele não sabe', () => {
		expect(cartaoDaCarteira(daCarteira)).toEqual({
			nome: 'Ana Paula Santos',
			detalhe: '312.884.705-19 · na sua carteira',
			quando: 'Atualizado em 04/03/2026',
			resumo: 'Unidade Torre A · 104',
			etapa: 'Negociação iniciada',
		})
	})

	it('sem unidade', () => {
		expect(cartaoDaCarteira({ ...daCarteira, unidade: null }).resumo).toBe('Sem unidade em vista')
	})
})
