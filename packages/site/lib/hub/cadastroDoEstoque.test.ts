import { describe, expect, it } from 'bun:test'
import { parcelaAceita, valorDaUnidadeAceito } from '../../../api/src/estoque/objects/valorDaUnidade'
import { ErroDaApi } from './api'
import {
	corpoDoEmpreendimento,
	EMPREENDIMENTO_VAZIO,
	enderecoDoViaCep,
	galeriaDoEmpreendimento,
	mascararCep,
	mensagemDoEnvioDaImagem,
	parcelaDigitada,
	validarEmpreendimento,
	valorDigitado,
	valoresDoEmpreendimento,
} from './cadastroDoEstoque'

const empreendimento = {
	...EMPREENDIMENTO_VAZIO,
	nome: '  Reserva do Vale ',
	cep: '58038000',
	logradouro: 'Av. Cabo Branco',
	numero: '1200',
	bairro: 'Cabo Branco',
	cidade: 'João Pessoa',
	uf: 'pb',
	caracteristicas: 'Piscina\n\n  Academia  \n',
}

describe('cadastro do estoque · empreendimento', () => {
	it('máscara do CEP', () => {
		expect(mascararCep('58038000')).toBe('58038-000')
		expect(mascararCep('580')).toBe('580')
		expect(mascararCep('58038-0001234')).toBe('58038-000')
	})

	it('formulário completo não tem erro, e o corpo manda o que a API espera', () => {
		expect(validarEmpreendimento(empreendimento)).toEqual({})
		const galeria = [{ chave: 'galeria/a.png', url: 'https://assinada/a.png?token=1' }]
		expect(corpoDoEmpreendimento(empreendimento, galeria)).toEqual({
			nome: 'Reserva do Vale',
			endereco: {
				logradouro: 'Av. Cabo Branco',
				numero: '1200',
				bairro: 'Cabo Branco',
				cidade: 'João Pessoa',
				uf: 'PB',
				cep: '58038-000',
			},
			descricao: '',
			caracteristicas: ['Piscina', 'Academia'],
			galeria: ['galeria/a.png'],
			valor: null,
			parcelaAPartirDe: null,
			quartos: null,
			metragem: null,
			entrega: null,
		})
	})

	/** Task 93 (reunião de 08/10): sem unidade, o valor do prédio é de onde saem simulação, VGV e comissão. */
	it('o valor do empreendimento vai como a string de duas casas; em branco, null', () => {
		expect(corpoDoEmpreendimento({ ...empreendimento, valor: 'R$ 281.000' }, []).valor).toBe('281000.00')
		expect(corpoDoEmpreendimento({ ...empreendimento, valor: '  ' }, []).valor).toBeNull()
	})

	/** Duda, D-17: o que o atendimento do Instagram informa. Em branco é null, que apaga na edição. */
	it('a parcela e os textos do atendimento vão aparados; em branco, null', () => {
		const corpo = corpoDoEmpreendimento(
			{
				...empreendimento,
				parcelaAPartirDe: '850,00',
				quartos: '  2 ou 3 quartos ',
				metragem: '45 a 52 m²',
				entrega: '   ',
			},
			[],
		)
		expect(corpo).toMatchObject({
			parcelaAPartirDe: '850.00',
			quartos: '2 ou 3 quartos',
			metragem: '45 a 52 m²',
			entrega: null,
		})
		expect(
			corpoDoEmpreendimento({ ...empreendimento, parcelaAPartirDe: ' ' }, []).parcelaAPartirDe,
		).toBeNull()
	})

	it('a parcela lê o jeito brasileiro e segue a regra da API', () => {
		expect(parcelaDigitada('850')).toBe('850.00')
		expect(parcelaDigitada('R$ 1.050,50')).toBe('1050.50')
		expect(parcelaDigitada('2.5')).toBe('2.50')
		for (const ruim of ['0', '0,00', 'abc', '-1', '123456789']) expect(parcelaDigitada(ruim)).toBeNull()
		for (const texto of ['850', '1.050,50', '2.5', '99999999,99', '0', '123456789']) {
			const p = parcelaDigitada(texto)
			if (p) expect(parcelaAceita(p)).toBe(true)
		}
	})

	it('parcela e textos do atendimento são opcionais, mas digitados têm de valer', () => {
		expect(validarEmpreendimento(empreendimento)).toEqual({})
		expect(
			validarEmpreendimento({ ...empreendimento, parcelaAPartirDe: '0' }).parcelaAPartirDe?.mensagem,
		).toBe('Parcela inválida. Use só números, como 850,00.')
		expect(
			validarEmpreendimento({ ...empreendimento, parcelaAPartirDe: 'abc' }).parcelaAPartirDe,
		).toBeDefined()
		expect(validarEmpreendimento({ ...empreendimento, quartos: 'x'.repeat(41) }).quartos?.mensagem).toBe(
			'Quartos passa de 40 caracteres.',
		)
		expect(
			validarEmpreendimento({ ...empreendimento, quartos: ` ${'x'.repeat(40)} ` }).quartos,
		).toBeUndefined()
		expect(validarEmpreendimento({ ...empreendimento, metragem: 'x'.repeat(41) }).metragem?.mensagem).toBe(
			'Metragem passa de 40 caracteres.',
		)
		expect(validarEmpreendimento({ ...empreendimento, entrega: 'x'.repeat(61) }).entrega?.mensagem).toBe(
			'Entrega passa de 60 caracteres.',
		)
	})

	it('valor do empreendimento é opcional, mas digitado tem de valer', () => {
		expect(validarEmpreendimento({ ...empreendimento, valor: '' }).valor).toBeUndefined()
		expect(validarEmpreendimento({ ...empreendimento, valor: 'trezentos mil' }).valor?.mensagem).toBe(
			'Valor inválido. Use só números, como 281.000,00.',
		)
	})

	it('a edição mostra o valor lido no formato de quem digita; sem valor, em branco', () => {
		const lido = {
			id: 'e1',
			nome: 'Reserva do Vale',
			endereco: {
				logradouro: 'Av. Cabo Branco',
				numero: '1200',
				bairro: 'Cabo Branco',
				cidade: 'João Pessoa',
				uf: 'PB',
				cep: '58038000',
			},
			descricao: '',
			caracteristicas: [],
			galeria: [],
			galeriaChaves: [],
			publicado: true,
		}
		expect(valoresDoEmpreendimento({ ...lido, valor: '281000.00' }).valor).toBe('281.000')
		expect(valoresDoEmpreendimento({ ...lido, valor: '281000.50' }).valor).toBe('281.000,50')
		expect(valoresDoEmpreendimento({ ...lido, valor: null }).valor).toBe('')
		// a API de antes da task 93 não manda o campo
		expect(valoresDoEmpreendimento(lido).valor).toBe('')
		// a API de antes da Duda não manda os campos do atendimento
		expect(valoresDoEmpreendimento(lido)).toMatchObject({
			parcelaAPartirDe: '',
			quartos: '',
			metragem: '',
			entrega: '',
		})
		expect(
			valoresDoEmpreendimento({
				...lido,
				parcelaAPartirDe: '1050.50',
				quartos: '2 quartos',
				metragem: null,
				entrega: 'Dez/2027',
			}),
		).toMatchObject({ parcelaAPartirDe: '1.050,50', quartos: '2 quartos', metragem: '', entrega: 'Dez/2027' })
	})

	it('a galeria vai como chave, nunca como URL', () => {
		const corpo = corpoDoEmpreendimento(empreendimento, [
			{ chave: 'galeria/x.jpg', url: 'blob:http://localhost/123' },
			{ chave: 'galeria/y.png', url: null },
		])
		expect(corpo.galeria).toEqual(['galeria/x.jpg', 'galeria/y.png'])
	})

	it('exige só o nome e valida CEP e UF quando preenchidos', () => {
		const erros = validarEmpreendimento(EMPREENDIMENTO_VAZIO)
		expect(Object.keys(erros)).toEqual(['nome'])
		expect(
			validarEmpreendimento({ ...EMPREENDIMENTO_VAZIO, nome: 'Cidade Jardim', bairro: 'Novo Geisel' }),
		).toEqual({})
		expect(validarEmpreendimento({ ...empreendimento, cep: 'abcdefgh' }).cep).toBeDefined()
		const ruins = validarEmpreendimento({ ...empreendimento, cep: '5803', uf: 'Paraíba' })
		expect(ruins.cep?.mensagem).toContain('8 dígitos')
		expect(ruins.uf?.mensagem).toContain('duas letras')
		expect(validarEmpreendimento({ ...empreendimento, nome: 'x'.repeat(161) }).nome).toBeDefined()
	})

	it('galeria da edição: chave com a sua miniatura, ou todas sem miniatura se uma sumiu', () => {
		expect(galeriaDoEmpreendimento({ galeriaChaves: ['galeria/a.png'], galeria: ['u1'] })).toEqual([
			{ chave: 'galeria/a.png', url: 'u1' },
		])
		expect(
			galeriaDoEmpreendimento({ galeriaChaves: ['galeria/a.png', 'galeria/b.png'], galeria: ['u2'] }),
		).toEqual([
			{ chave: 'galeria/a.png', url: null },
			{ chave: 'galeria/b.png', url: null },
		])
	})

	it('ViaCEP: preenche só o que veio, e CEP inexistente não preenche nada', () => {
		expect(
			enderecoDoViaCep({
				logradouro: 'Av. Cabo Branco',
				bairro: 'Cabo Branco',
				localidade: 'João Pessoa',
				uf: 'PB',
			}),
		).toEqual({ logradouro: 'Av. Cabo Branco', bairro: 'Cabo Branco', cidade: 'João Pessoa', uf: 'PB' })
		expect(enderecoDoViaCep({ logradouro: '', bairro: '', localidade: 'Conde', uf: 'PB' })).toEqual({
			cidade: 'Conde',
			uf: 'PB',
		})
		expect(enderecoDoViaCep({ erro: 'true' })).toBeNull()
	})
})

describe('cadastro do estoque · valor', () => {
	it('valor vira a string de duas casas que a API aceita', () => {
		expect(valorDigitado('R$ 342.000')).toBe('342000.00')
		expect(valorDigitado('342.000,5')).toBe('342000.50')
		expect(valorDigitado('342000.50')).toBe('342000.50') // anexo B, item 40
		expect(valorDigitado('12345678901')).toBeNull() // 11 dígitos inteiros: a regex da API recusa
		expect(valorDigitado('trezentos mil')).toBeNull()
		expect(valorDigitado('1,234')).toBeNull()
	})

	/** Review da #188: o contrato congela o valor como VGV, e a API recusa unidade de R$ 0. */
	it('valor zero não passa, e o formulário recusa o mesmo que a API', () => {
		expect(valorDigitado('0')).toBeNull()
		expect(valorDigitado('R$ 0,00')).toBeNull()
		expect(valorDigitado('0,01')).toBe('0.01')
		for (const texto of ['0', '0,00', '0,01', '1', '342.000', '342000.5', '9999999999,99', '12345678901']) {
			const decimal = valorDigitado(texto)
			const naApi = decimal !== null && valorDaUnidadeAceito(decimal)
			expect({ texto, aceito: decimal !== null }).toEqual({ texto, aceito: naApi })
		}
		for (const naApi of ['0', '0.00', '0.01', '342000.50'])
			expect({ naApi, aceito: valorDigitado(naApi) !== null }).toEqual({
				naApi,
				aceito: valorDaUnidadeAceito(naApi),
			})
	})
})

describe('cadastro do estoque · falha no envio de imagem da galeria', () => {
	it('acima do limite da G05, diz o limite', () => {
		expect(
			mensagemDoEnvioDaImagem('sala.png', new ErroDaApi(422, 'ARQUIVO_ACIMA_DO_LIMITE', { limiteMb: '10' })),
		).toBe('sala.png passa do limite de 10 MB por arquivo.')
	})

	it('acima do teto, que a API recusa como entrada inválida, diz o teto', () => {
		expect(mensagemDoEnvioDaImagem('fachada.jpg', new ErroDaApi(400, 'ENTRADA_INVALIDA'))).toBe(
			'fachada.jpg passa do limite de 50 MB por arquivo.',
		)
		expect(mensagemDoEnvioDaImagem('fachada.jpg', 'acima-do-teto')).toBe(
			'fachada.jpg passa do limite de 50 MB por arquivo.',
		)
	})

	it('o resto é falha de envio', () => {
		expect(mensagemDoEnvioDaImagem('sala.png', new Error('rede'))).toBe(
			'Não deu para enviar sala.png. Tente de novo.',
		)
	})
})
