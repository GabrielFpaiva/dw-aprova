import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ErroDaApi } from './api'
import {
	avisoDaNovaTentativa,
	avisoDoLeadCadastrado,
	corpoDoLead,
	cpfRepetidoNoLead,
	mensagemDaNovaTentativa,
	mensagemDoCadastroDeLead,
	ORIGENS_DO_LEAD,
	rotuloDaOrigem,
	validarLead,
} from './cadastroDeLead'

const valido = {
	nome: 'Marcos Vieira',
	cpf: '529.982.247-25',
	telefone: '(83) 9 9876-5432',
	email: '',
	consentimento: true,
	origem: '',
	observacao: '',
}

describe('novo lead · validação (a mesma régua do POST /leads/cadastro)', () => {
	it('nome, CPF e telefone bastam: o e-mail é opcional', () => {
		expect(validarLead(valido)).toEqual({})
	})

	it('nome em branco e nome acima de 120 caracteres', () => {
		expect(validarLead({ ...valido, nome: ' ' }).nome).toBe('Informe o nome completo.')
		expect(validarLead({ ...valido, nome: 'a'.repeat(121) }).nome).toBe('Use até 120 caracteres no nome.')
		expect(validarLead({ ...valido, nome: ` ${'a'.repeat(120)} ` }).nome).toBeUndefined()
	})

	it('CPF incompleto e CPF com dígito que não confere', () => {
		expect(validarLead({ ...valido, cpf: '529.982.247-2' }).cpf).toBe(
			'CPF incompleto. Confira os 11 dígitos.',
		)
		expect(validarLead({ ...valido, cpf: '529.982.247-26' }).cpf).toBe('CPF inválido. Confira os números.')
		expect(validarLead({ ...valido, cpf: '' }).cpf).toBe('Informe o CPF.')
	})

	it('telefone sem DDD', () => {
		expect(validarLead({ ...valido, telefone: '9876-5432' }).telefone).toBe(
			'Telefone incompleto. Inclua o DDD.',
		)
		expect(validarLead({ ...valido, telefone: '' }).telefone).toBe('Informe o telefone.')
	})

	it('e-mail preenchido é conferido: sem @, sem domínio, acima de 160', () => {
		expect(validarLead({ ...valido, email: 'marcos' }).email).toBe('Falta o @ do e-mail.')
		expect(validarLead({ ...valido, email: 'marcos@gmail' }).email).toBe('Falta o domínio depois do @.')
		expect(validarLead({ ...valido, email: `${'a'.repeat(150)}@exemplo.com` }).email).toBe(
			'Use até 160 caracteres no e-mail.',
		)
		expect(validarLead({ ...valido, email: '  ' }).email).toBeUndefined()
	})
})

describe('novo lead · corpo do POST /leads/cadastro', () => {
	it('sem máscara e sem espaço nas pontas', () => {
		expect(corpoDoLead({ ...valido, nome: ' Marcos Vieira ', email: ' marcos@exemplo.com ' })).toEqual({
			nome: 'Marcos Vieira',
			cpf: '52998224725',
			telefone: '83998765432',
			email: 'marcos@exemplo.com',
			consentimento: true,
		})
	})

	it('e-mail em branco não vai no corpo (a API recusaria a string vazia)', () => {
		expect(corpoDoLead({ ...valido, email: '  ' })).not.toHaveProperty('email')
	})
})

describe('novo lead · CPF já cadastrado', () => {
	it('da carteira de quem cadastra: a mensagem no CPF e o id para abrir o cliente', () => {
		const erro = new ErroDaApi(409, 'CLIENTE_JA_CADASTRADO', { clienteId: 'c-1' })
		expect(cpfRepetidoNoLead(erro)).toEqual({
			mensagem: 'Esse CPF já é cliente da sua carteira.',
			clienteId: 'c-1',
		})
	})

	it('de outra carteira, ou de ninguém: a mensagem da B14, sem dado nenhum do cliente', () => {
		const erro = new ErroDaApi(409, 'CLIENTE_FORA_DA_CARTEIRA', {})
		expect(cpfRepetidoNoLead(erro)).toEqual({
			mensagem: 'CPF já cadastrado fora da sua carteira. Fale com o Gerente.',
		})
	})

	it('outro erro não é CPF repetido', () => {
		expect(cpfRepetidoNoLead(new ErroDaApi(400, 'ENTRADA_INVALIDA', {}))).toBeNull()
		expect(cpfRepetidoNoLead(new Error('rede'))).toBeNull()
	})
})

describe('novo lead · mensagens', () => {
	it('entrada recusada pela API manda conferir os campos', () => {
		expect(mensagemDoCadastroDeLead(new ErroDaApi(400, 'ENTRADA_INVALIDA', {}))).toBe(
			'A API recusou algum campo. Confira os dados e tente de novo.',
		)
	})

	it('falha antes de gravar: nada foi salvo', () => {
		expect(mensagemDoCadastroDeLead(new Error('rede'))).toBe(
			'Não foi possível cadastrar o lead. Nada foi salvo — tente de novo.',
		)
	})

	it('o aviso de sucesso diz onde o lead está', () => {
		expect(avisoDoLeadCadastrado('Marcos Vieira', false, null)).toBe(
			'Lead de Marcos Vieira cadastrado. Ele está em Meus leads.',
		)
	})
})

/** Decisão de 30/09: o Gerente também cadastra, e o lead vai para o corretor com menos clientes (como a B14). */
describe('novo lead · pelo Gerente', () => {
	it('CPF repetido: o Gerente vê todos os clientes, então não fala em carteira, e leva ao cliente', () => {
		const erro = new ErroDaApi(409, 'CLIENTE_JA_CADASTRADO', { clienteId: 'c-1' })
		expect(cpfRepetidoNoLead(erro, true)).toEqual({ mensagem: 'Esse CPF já é cliente.', clienteId: 'c-1' })
	})

	it('sem corretor ativo, manda ativar um na Equipe', () => {
		expect(mensagemDoCadastroDeLead(new ErroDaApi(409, 'SEM_CORRETOR_ATIVO', {}))).toBe(
			'Não há corretor ativo para receber o lead. Ative um corretor na Equipe e tente de novo.',
		)
	})

	it('o aviso diz para onde o lead foi, como a B14 diz do cliente', () => {
		expect(avisoDoLeadCadastrado('Marcos Vieira', true, null)).toBe(
			'Lead de Marcos Vieira cadastrado e já na carteira do corretor com menos clientes.',
		)
	})
})

/**
 * Review do Codex na #151: a regra do e-mail era mais frouxa que o `z.email()` da API, e o diálogo
 * mandava o que ela recusa, com o "confira os dados" genérico de volta.
 */
describe('novo lead · e-mail com a régua da API', () => {
	it('ponto duplo e domínio de uma letra são recusados no campo', () => {
		expect(validarLead({ ...valido, email: 'marcos..vieira@example.com' }).email).toBe(
			'E-mail inválido. Confira o endereço.',
		)
		expect(validarLead({ ...valido, email: 'marcos@example.c' }).email).toBe(
			'E-mail inválido. Confira o endereço.',
		)
		expect(validarLead({ ...valido, email: '.marcos@example.com' }).email).toBe(
			'E-mail inválido. Confira o endereço.',
		)
	})

	it('o que a API aceita passa, com maiúsculas e espaço nas pontas', () => {
		for (const email of [' Marcos.Vieira@Example.com ', "o'neil+dw@exemplo.com.br", 'a_b-c@sub.dominio.io'])
			expect(validarLead({ ...valido, email }).email).toBeUndefined()
	})
})

/**
 * A análise de crédito automática (decisão do Gabriel, 30/09): o diálogo exige a autorização declarada,
 * e o aviso do cadastro diz o que a análise deu.
 */
describe('novo lead · autorização e análise de crédito', () => {
	it('sem a autorização declarada, o lead não é cadastrado', () => {
		expect(validarLead({ ...valido, consentimento: false }).consentimento).toBe(
			'Confirme que o cliente autorizou a consulta de crédito.',
		)
		expect(validarLead(valido).consentimento).toBeUndefined()
	})

	it('o corpo leva a declaração', () => {
		expect(corpoDoLead(valido)).toMatchObject({ consentimento: true })
	})

	it('o aviso do cadastro diz o que a análise deu', () => {
		expect(avisoDoLeadCadastrado('Marcos Vieira', false, 'LIBERADO')).toBe(
			'Lead de Marcos Vieira cadastrado, com o crédito aprovado: já pode negociar.',
		)
		expect(avisoDoLeadCadastrado('Marcos Vieira', false, 'BLOQUEADO')).toBe(
			'Lead de Marcos Vieira cadastrado, com o crédito reprovado. Ele está em Meus leads.',
		)
		expect(avisoDoLeadCadastrado('Marcos Vieira', false, 'PENDENTE')).toBe(
			'Lead de Marcos Vieira cadastrado. A análise de crédito não respondeu: tente de novo em Meus leads.',
		)
		expect(avisoDoLeadCadastrado('Marcos Vieira', true, 'BLOQUEADO')).toBe(
			'Lead de Marcos Vieira cadastrado na carteira do corretor com menos clientes, com o crédito reprovado.',
		)
	})

	it('o "Tentar de novo" diz o que a análise deu, e a pendência segue como erro', () => {
		expect(avisoDaNovaTentativa('LIBERADO')).toBe('Crédito aprovado: o lead foi liberado.')
		expect(avisoDaNovaTentativa('BLOQUEADO')).toBe('Crédito reprovado: o lead segue na fila.')
		expect(avisoDaNovaTentativa('PENDENTE')).toBeNull()
	})

	it('as recusas do "Tentar de novo" mandam ao que resolve', () => {
		expect(mensagemDaNovaTentativa(new ErroDaApi(409, 'CONSULTA_NAO_PENDENTE', {}))).toBe(
			'A consulta deste lead já respondeu. Atualize a página.',
		)
		expect(mensagemDaNovaTentativa(new ErroDaApi(409, 'BUREAU_NAO_CONFIGURADO', {}))).toBe(
			'A consulta de crédito foi desligada. Libere o lead com o motivo.',
		)
		expect(mensagemDaNovaTentativa(new Error('rede'))).toBe(
			'Não foi possível tentar a consulta agora. Tente de novo.',
		)
	})
})

describe('novo lead · origem e observação (opcionais)', () => {
	it('a lista de origens é a do enum da API, com rótulo em português', () => {
		// lê o enum da API: se ela ganhar uma origem, o site não diverge em silêncio
		const fonte = readFileSync(join(import.meta.dir, '../../../api/src/lead/enums/OrigemDoLead.ts'), 'utf-8')
		const daApi = [...fonte.matchAll(/^\s*([A-Z_]+) = '([A-Z_]+)',?$/gm)].map(m => m[2])
		expect(daApi.length).toBeGreaterThan(0)
		expect(ORIGENS_DO_LEAD.map(o => o.valor as string)).toEqual(daApi as string[])
		expect(rotuloDaOrigem('PLANTAO_LOJA')).toBe('Plantão/loja')
		expect(rotuloDaOrigem(null)).toBeNull()
	})

	it('sem origem nem observação, nada vai no corpo', () => {
		const corpo = corpoDoLead({ ...valido, observacao: '   ' })
		expect(corpo).not.toHaveProperty('origem')
		expect(corpo).not.toHaveProperty('observacao')
	})

	it('com as duas, vão no corpo, a observação sem espaço nas pontas', () => {
		expect(
			corpoDoLead({ ...valido, origem: 'INDICACAO', observacao: ' liga depois das 18h ' }),
		).toMatchObject({
			origem: 'INDICACAO',
			observacao: 'liga depois das 18h',
		})
	})

	it('observação acima de 500 caracteres é recusada no campo, como a API recusaria', () => {
		expect(validarLead({ ...valido, observacao: 'x'.repeat(500) }).observacao).toBeUndefined()
		expect(validarLead({ ...valido, observacao: 'x'.repeat(501) }).observacao).toBe(
			'Use até 500 caracteres na observação.',
		)
	})
})
