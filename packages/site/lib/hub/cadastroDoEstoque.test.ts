import { describe, expect, it } from 'bun:test'
import { valorDaUnidadeAceito } from '../../../api/src/estoque/objects/valorDaUnidade'
import { ErroDaApi } from './api'
import {
	avisoDoValorDaUnidade,
	caminhoDasUnidades,
	corpoDaUnidade,
	corpoDoEmpreendimento,
	EMPREENDIMENTO_VAZIO,
	enderecoDoViaCep,
	galeriaDoEmpreendimento,
	mascararCep,
	mensagemDoEnvioDaImagem,
	metragemDigitada,
	UNIDADE_VAZIA,
	validarEmpreendimento,
	validarUnidade,
	valorDigitado,
	valoresDaUnidade,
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

const unidade = {
	bloco: 'T2',
	numero: '704',
	andar: '7',
	planta: '3Q suíte',
	quartos: '3',
	metragem: '78,5',
	valor: 'R$ 342.000,50',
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
		})
	})

	it('a galeria vai como chave, nunca como URL', () => {
		const corpo = corpoDoEmpreendimento(empreendimento, [
			{ chave: 'galeria/x.jpg', url: 'blob:http://localhost/123' },
			{ chave: 'galeria/y.png', url: null },
		])
		expect(corpo.galeria).toEqual(['galeria/x.jpg', 'galeria/y.png'])
	})

	it('aponta cada campo em branco e o CEP e a UF inválidos', () => {
		const erros = validarEmpreendimento(EMPREENDIMENTO_VAZIO)
		expect(Object.keys(erros).sort()).toEqual(
			['bairro', 'cep', 'cidade', 'logradouro', 'nome', 'numero', 'uf'].sort(),
		)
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

describe('cadastro do estoque · unidade', () => {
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
		expect(validarUnidade({ ...UNIDADE_VAZIA, valor: '0' }).valor?.mensagem).toBe(
			'O valor da unidade tem de ser maior que zero.',
		)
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

	/**
	 * Review da #188: a venda congela o VGV no contrato (task 70). A unidade reservada ou vendida já
	 * passou do contrato (`MOVIMENTO_DE_UNIDADE`: o contrato reserva, a entrega vende), e a mudança de
	 * preço não chega à venda; a em negociação ainda não assinou, e o contrato leva o valor de hoje.
	 */
	it('o aviso do valor diz o que a mudança de preço alcança em cada estado', () => {
		expect(avisoDoValorDaUnidade('EM_NEGOCIACAO')).toBe(
			'Esta unidade está em negociação e o contrato ainda não foi assinado. O valor salvo aqui é o que a venda vai registrar na assinatura.',
		)
		for (const estado of ['RESERVADA', 'VENDIDA'] as const)
			expect(avisoDoValorDaUnidade(estado)).toContain(
				'A venda mantém o VGV registrado na assinatura do contrato: mudar aqui muda só o preço atual da unidade.',
			)
		expect(avisoDoValorDaUnidade('RESERVADA')).toStartWith(
			'Esta unidade está reservada: o contrato já foi assinado.',
		)
		expect(avisoDoValorDaUnidade('VENDIDA')).toStartWith('Esta unidade já foi vendida.')
		for (const estado of ['DISPONIVEL', 'BLOQUEADA'] as const)
			expect(avisoDoValorDaUnidade(estado)).toBeUndefined()
	})

	it('metragem aceita vírgula e ponto, com até duas casas', () => {
		expect(metragemDigitada('78,5')).toBe(78.5)
		expect(metragemDigitada('78.50 m²')).toBe(78.5)
		expect(metragemDigitada('1.200,25')).toBe(1200.25)
		expect(metragemDigitada('78,555')).toBeNull()
		expect(metragemDigitada('0')).toBeNull()
		expect(metragemDigitada('1000000')).toBeNull()
	})

	it('corpo: números como número e valor como string', () => {
		expect(validarUnidade(unidade)).toEqual({})
		expect(corpoDaUnidade('e1', unidade)).toEqual({
			empreendimentoId: 'e1',
			bloco: 'T2',
			numero: '704',
			andar: 7,
			planta: '3Q suíte',
			quartos: 3,
			metragem: 78.5,
			valor: '342000.50',
		})
	})

	it('aponta o campo que a API recusaria', () => {
		expect(Object.keys(validarUnidade(UNIDADE_VAZIA)).sort()).toEqual(
			['andar', 'bloco', 'metragem', 'numero', 'planta', 'quartos', 'valor'].sort(),
		)
		const erros = validarUnidade({ ...unidade, valor: '342000,555', andar: '7,5', quartos: '-1' })
		expect(erros.valor?.mensagem).toContain('dois centavos')
		expect(erros.andar).toBeDefined()
		expect(erros.quartos).toBeDefined()
		expect(validarUnidade({ ...unidade, andar: '-1', quartos: '0' })).toEqual({})
		expect(validarUnidade({ ...unidade, bloco: 'x'.repeat(33) }).bloco).toBeDefined()
	})

	it('a edição mostra o que está salvo no formato brasileiro, e volta igual', () => {
		const lida = {
			id: 'u1',
			empreendimentoId: 'e1',
			bloco: 'T2',
			numero: '704',
			andar: 7,
			planta: '3Q',
			quartos: 3,
			metragem: 78.5,
			valor: '342000.00',
			estado: 'DISPONIVEL' as const,
		}
		const valores = valoresDaUnidade(lida)
		expect(valores).toMatchObject({ metragem: '78,5', valor: '342.000' })
		expect(corpoDaUnidade('e1', valores)).toMatchObject({ metragem: 78.5, valor: '342000.00' })
		expect(valoresDaUnidade({ ...lida, valor: '342000.50' }).valor).toBe('342.000,50')
	})
})

describe('caminhoDasUnidades', () => {
	/** Salvar no formulário volta à lista, que relê por esta chave antes (N1): sem ela, a unidade nova faltava. */
	it('é a leitura da aba Todas, que é onde a lista abre', () => {
		expect(caminhoDasUnidades('e1')).toBe('/hub/admin/imoveis/e1')
	})
})

/**
 * Anexo B, P2 do N6: foto acima de 50 MB caía em "Tente de novo" (o zod da API recusa acima do teto
 * com ENTRADA_INVALIDA, antes de olhar o limite da G05), e com várias fotos a última falha apagava as
 * outras. Cada falha tem a sua frase, e a tela junta todas.
 */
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
