import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
	CPF_DE_OUTRA_CARTEIRA,
	corpoDoCadastro,
	cpfRepetido,
	EMAIL_DA_API,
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
	estadoCivil: 'CASADO',
	primeiroImovel: 'SIM',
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

	it('todos os campos são obrigatórios', () => {
		const vazio = { nome: '  ', cpf: '', telefone: '', email: '', estadoCivil: '', primeiroImovel: '' }
		expect(Object.keys(validarCadastro(vazio)).sort()).toEqual([
			'cpf',
			'email',
			'estadoCivil',
			'nome',
			'primeiroImovel',
			'telefone',
		])
	})

	it('a ordem das pendências é a dos campos no pen', () => {
		expect(Object.keys(validarCadastro({ ...valido, email: 'x', cpf: '1' }))).toEqual(['cpf', 'email'])
	})

	/** Task 57: o estado civil é declarado no cadastro, e a tela diz que todos os campos são obrigatórios. */
	it('sem estado civil, ou com um fora da lista da API: pendência depois do e-mail', () => {
		expect(validarCadastro({ ...valido, estadoCivil: '' }).estadoCivil).toEqual({
			mensagem: 'Escolha o estado civil.',
			pendencia: 'Estado civil em branco',
		})
		expect(validarCadastro({ ...valido, estadoCivil: 'NAMORANDO' }).estadoCivil).toBeDefined()
		expect(Object.keys(validarCadastro({ ...valido, email: 'x', estadoCivil: '' }))).toEqual([
			'email',
			'estadoCivil',
		])
	})

	/** Task 84 (reunião de 08/10): "É o primeiro imóvel?" é obrigatório, e a pendência vem por último. */
	it('sem a resposta do primeiro imóvel: pendência depois do estado civil', () => {
		expect(validarCadastro({ ...valido, primeiroImovel: '' }).primeiroImovel).toEqual({
			mensagem: 'Responda se é o primeiro imóvel.',
			pendencia: 'Primeiro imóvel em branco',
		})
		expect(Object.keys(validarCadastro({ ...valido, estadoCivil: '', primeiroImovel: '' }))).toEqual([
			'estadoCivil',
			'primeiroImovel',
		])
	})

	/** Task 58: o Serasa saiu do fluxo, e a caixa da consulta do CPF com ele. */
	it('não há confirmação de consentimento a cobrar', () => {
		expect(Object.keys(validarCadastro({ ...valido, cpf: '1', email: 'x' }))).toEqual(['cpf', 'email'])
	})
})

describe('cadastro de cliente · o corpo do POST /clientes', () => {
	/** Sem `corretorId`: só o corretor cadastra, e a API pega o dele do login. */
	it('sem máscara, sem consentimento (task 58) e sem corretor', () => {
		expect(corpoDoCadastro(valido)).toEqual({
			nome: 'Ana Paula Santos',
			cpf: '52998224725',
			telefone: '83999124477',
			email: 'ana.paula.santos@gmail.com',
			estadoCivil: 'CASADO',
			primeiroImovel: true,
		})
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

	/**
	 * Anexo B, item 23: a API responde o mesmo código para o cliente de outro corretor e para o que
	 * ainda não tem corretor (de propósito: não diz de quem é). "Com outro corretor" mentia no segundo.
	 */
	it('fora da carteira (de outro corretor ou sem corretor): um texto que vale para os dois, sem dado nenhum', () => {
		expect(cpfRepetido('CLIENTE_FORA_DA_CARTEIRA', {})).toEqual({ tipo: 'fora-da-carteira' })
		expect(CPF_DE_OUTRA_CARTEIRA.mensagem).toBe('CPF já cadastrado fora da sua carteira. Fale com o Gerente.')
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

/**
 * A cópia da regra do `z.email()` (review do Codex na #151) não pode divergir do Zod que a API usa:
 * lê a regex do pacote instalado na API e compara as duas nos mesmos endereços.
 */
describe('cadastro de cliente · e-mail igual ao da API', () => {
	const fonte = readFileSync(
		join(import.meta.dir, '..', '..', '..', 'api', 'node_modules', 'zod', 'v4', 'core', 'regexes.js'),
		'utf8',
	)
	const doZod = new RegExp((fonte.match(/export const email = \/(.+)\/;/) as RegExpMatchArray)[1] as string)

	it('as duas regras concordam', () => {
		for (const email of [
			'ana.paula.santos@gmail.com',
			"o'neil+dw@exemplo.com.br",
			'a_b-c@sub.dominio.io',
			'marcos..vieira@example.com',
			'marcos@example.c',
			'.marcos@example.com',
			'marcos.@example.com',
			'marcos@-example.com',
			'marcos@example..com',
			'marcos@exemplo.com.',
		])
			expect([email, EMAIL_DA_API.test(email)]).toEqual([email, doZod.test(email)])
	})
})
