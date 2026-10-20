import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import {
	BANCO_PADRAO,
	BANCOS,
	bancoInicialDoEnvio,
	corpoDoEnvio,
	editarEnvio,
	encerraOEnvio,
	hojeDigitado,
	mascararData,
	mensagemDoErroDoProcesso,
	PROTOCOLO_MAXIMO,
} from './envioAoBanco'

/** 29/09/2026, 8h30 em Fortaleza: de manhã, o meio-dia de hoje ainda é futuro. */
const MANHA = new Date('2026-09-29T08:30:00-03:00')

describe('corpoDoEnvio', () => {
	it('envio de hoje vai com o instante do registro, não com o meio-dia (que de manhã é futuro)', () => {
		expect(corpoDoEnvio('  2026-0841 ', '29/09/2026', 'CAIXA', MANHA)).toEqual({
			corpo: { protocolo: '2026-0841', enviadoEm: MANHA.toISOString(), banco: 'CAIXA' },
		})
	})

	it('envio de outro dia vai como o meio-dia de Fortaleza daquele dia', () => {
		expect(corpoDoEnvio('2026-0841', '25/09/2026', 'CAIXA', MANHA)).toEqual({
			corpo: { protocolo: '2026-0841', enviadoEm: '2026-09-25T15:00:00.000Z', banco: 'CAIXA' },
		})
	})

	it('à noite em Fortaleza (já amanhã em UTC), hoje ainda é hoje', () => {
		const noite = new Date('2026-09-29T23:30:00-03:00')
		expect(corpoDoEnvio('2026-0841', '29/09/2026', 'CAIXA', noite)).toEqual({
			corpo: { protocolo: '2026-0841', enviadoEm: noite.toISOString(), banco: 'CAIXA' },
		})
	})

	it('sem protocolo, recusa no campo do protocolo', () => {
		expect(corpoDoEnvio('   ', '29/09/2026', 'CAIXA', MANHA)).toEqual({
			erro: 'Escreva o protocolo que o banco deu ao envio.',
			campo: 'protocolo',
		})
	})

	it('protocolo acima do que a API aceita (200, depois do trim) recusa antes de chamar', () => {
		expect(PROTOCOLO_MAXIMO).toBe(200)
		expect(corpoDoEnvio(` ${'1'.repeat(200)} `, '29/09/2026', 'CAIXA', MANHA)).toHaveProperty('corpo')
		expect(corpoDoEnvio('1'.repeat(201), '29/09/2026', 'CAIXA', MANHA)).toEqual({
			erro: 'O protocolo tem no máximo 200 caracteres.',
			campo: 'protocolo',
		})
	})

	it('data que não existe ou fora do formato recusa no campo da data', () => {
		for (const texto of ['', '31/02/2026', '29/9/2026', 'ontem']) {
			expect(corpoDoEnvio('2026-0841', texto, 'CAIXA', MANHA)).toEqual({
				erro: 'Data inválida. Use dd/mm/aaaa.',
				campo: 'data',
			})
		}
	})

	/**
	 * Review da #129: `Date.UTC` remapeia os anos 0–99 para 1900–1999, e "29/09/0026" passava como
	 * 29/09/1926, um dia no passado. Envio ao banco antes de 2000 é erro de digitação.
	 */
	it('ano antes de 2000 recusa no campo da data, em vez de virar 19xx', () => {
		for (const texto of ['29/09/0026', '29/09/0099', '29/09/1999', '01/01/0000']) {
			expect(corpoDoEnvio('2026-0841', texto, 'CAIXA', MANHA)).toEqual({
				erro: 'Confira o ano: o envio ao banco não é de antes de 2000.',
				campo: 'data',
			})
		}
		expect(corpoDoEnvio('2026-0841', '01/01/2000', 'CAIXA', MANHA)).toEqual({
			corpo: { protocolo: '2026-0841', enviadoEm: '2000-01-01T15:00:00.000Z', banco: 'CAIXA' },
		})
	})

	it('data no futuro recusa: o envio já aconteceu', () => {
		expect(corpoDoEnvio('2026-0841', '30/09/2026', 'CAIXA', MANHA)).toEqual({
			erro: 'A data do envio não pode ser depois de hoje.',
			campo: 'data',
		})
	})
})

describe('hojeDigitado', () => {
	it('é o dia civil de Fortaleza, mesmo quando em UTC já é amanhã', () => {
		expect(hojeDigitado(new Date('2026-09-29T23:30:00-03:00'))).toBe('29/09/2026')
	})
})

describe('mascararData', () => {
	it('só dígitos, com as barras no lugar enquanto se digita', () => {
		expect(mascararData('2')).toBe('2')
		expect(mascararData('290')).toBe('29/0')
		expect(mascararData('29092026')).toBe('29/09/2026')
		expect(mascararData('29/09/2026')).toBe('29/09/2026')
		expect(mascararData('29-09-2026 extra 1')).toBe('29/09/2026')
		expect(mascararData('abc')).toBe('')
	})
})

describe('mensagemDoErroDoProcesso', () => {
	const GENERICA = 'Não foi possível registrar o envio. Tente de novo.'

	it('protocolo repetido diz o que conferir', () => {
		expect(mensagemDoErroDoProcesso(new ErroDaApi(409, 'PROTOCOLO_JA_USADO'), GENERICA)).toBe(
			'Esse protocolo já está registrado em outro processo. Confira o número que o banco deu.',
		)
	})

	it('processo que mudou de etapa, correção em aberto e negociação encerrada têm texto próprio', () => {
		const textos = [
			'TRANSICAO_DE_PROCESSO_INVALIDA',
			'CORRECAO_EM_ABERTO',
			'NEGOCIACAO_ENCERRADA',
			'PROCESSO_NAO_ENCONTRADO',
			'ENTRADA_INVALIDA',
		].map(codigo => mensagemDoErroDoProcesso(new ErroDaApi(409, codigo), GENERICA))
		for (const texto of textos) expect(texto).not.toBe(GENERICA)
		expect(new Set(textos).size).toBe(textos.length)
	})

	/**
	 * Task 40: a API recusa a data pela mesma regra do campo. Chega aqui o que a tela deixou passar (o dia
	 * virou com o diálogo aberto), e as duas camadas dizem igual.
	 */
	it('a data recusada pela API diz o mesmo que o campo', () => {
		const agora = new Date('2026-10-09T18:00:00.000Z')
		const doCampo = (data: string) => (corpoDoEnvio('CX-1', data, 'CAIXA', agora) as { erro: string }).erro
		expect(mensagemDoErroDoProcesso(new ErroDaApi(422, 'ENVIADO_EM_NO_FUTURO'), GENERICA)).toBe(
			doCampo('10/10/2026'),
		)
		expect(mensagemDoErroDoProcesso(new ErroDaApi(422, 'ENVIADO_EM_INVALIDO'), GENERICA)).toBe(
			doCampo('31/12/1999'),
		)
	})

	it('erro sem código conhecido, ou que nem veio da API, fica com a genérica de quem chamou', () => {
		expect(mensagemDoErroDoProcesso(new ErroDaApi(500, 'ERRO_INESPERADO'), GENERICA)).toBe(GENERICA)
		expect(mensagemDoErroDoProcesso(new TypeError('Failed to fetch'), GENERICA)).toBe(GENERICA)
	})

	it('nenhum texto fala em Caixa', () => {
		const codigos = [
			'PROTOCOLO_JA_USADO',
			'TRANSICAO_DE_PROCESSO_INVALIDA',
			'CORRECAO_EM_ABERTO',
			'NEGOCIACAO_ENCERRADA',
			'PROCESSO_NAO_ENCONTRADO',
			'ENTRADA_INVALIDA',
		]
		for (const codigo of codigos)
			expect(mensagemDoErroDoProcesso(new ErroDaApi(409, codigo), GENERICA)).not.toMatch(/caixa/i)
	})
})

describe('editarEnvio', () => {
	const comErroNa = (campo: 'protocolo' | 'data') => ({
		banco: 'CAIXA',
		protocolo: '',
		data: '01/01/2099',
		erroNoCampo: { campo, texto: 'o erro' },
	})

	it('mexer no campo do erro limpa o erro', () => {
		expect(editarEnvio(comErroNa('protocolo'), 'protocolo', '2026-0841').erroNoCampo).toBeUndefined()
		expect(editarEnvio(comErroNa('data'), 'data', '25/09/2026').erroNoCampo).toBeUndefined()
	})

	/** Review da #129: toda edição limpava o erro, mesmo o do outro campo, que continuava errado. */
	it('mexer no outro campo mantém o erro onde ele está', () => {
		expect(editarEnvio(comErroNa('data'), 'protocolo', '2026-0841')).toEqual({
			banco: 'CAIXA',
			protocolo: '2026-0841',
			data: '01/01/2099',
			erroNoCampo: { campo: 'data', texto: 'o erro' },
		})
		expect(editarEnvio(comErroNa('protocolo'), 'data', '25/09/2026').erroNoCampo).toEqual({
			campo: 'protocolo',
			texto: 'o erro',
		})
	})
})

describe('encerraOEnvio', () => {
	/**
	 * Review da #129: nesses dois a ação continua na leitura (ou o SWR guarda a antiga), e o diálogo
	 * ficava aberto com um botão que só repetia a falha.
	 */
	it('negociação encerrada e processo que não é mais seu fecham o diálogo', () => {
		expect(encerraOEnvio(new ErroDaApi(409, 'NEGOCIACAO_ENCERRADA'))).toBe(true)
		expect(encerraOEnvio(new ErroDaApi(404, 'PROCESSO_NAO_ENCONTRADO'))).toBe(true)
	})

	/** Task 105: o estado civil, o documento e a aprovação não se resolvem no diálogo. */
	it('as recusas das levas fecham o diálogo e dizem a quem cabe', () => {
		const GENERICA = 'Não foi possível registrar o envio. Tente de novo.'
		const textos = {
			ESTADO_CIVIL_NAO_DECLARADO:
				'O estado civil do cliente não foi declarado. O corretor declara em Documentos do cliente, e ele define a certidão da segunda leva.',
			DOCUMENTACAO_INCOMPLETA: 'Falta documento da primeira leva. O corretor anexa na tela do cliente.',
			DOCUMENTOS_NAO_APROVADOS: 'Aprove os documentos das duas levas antes do envio. Veja a aba Documentos.',
			RENDA_NAO_DECLARADA:
				'A renda do cliente não foi declarada. O corretor declara em Documentos do cliente.',
		}
		for (const [codigo, texto] of Object.entries(textos)) {
			expect(mensagemDoErroDoProcesso(new ErroDaApi(409, codigo), GENERICA)).toBe(texto)
			expect(encerraOEnvio(new ErroDaApi(409, codigo))).toBe(true)
		}
	})

	it('o que se corrige no diálogo, ou tenta de novo, não fecha', () => {
		for (const codigo of [
			'PROTOCOLO_JA_USADO',
			'TRANSICAO_DE_PROCESSO_INVALIDA',
			'ENTRADA_INVALIDA',
			'ERRO_INESPERADO',
		])
			expect(encerraOEnvio(new ErroDaApi(409, codigo))).toBe(false)
		expect(encerraOEnvio(new TypeError('Failed to fetch'))).toBe(false)
	})
})

/**
 * Review da #219 (Codex): o PDF assinado que sumiu do storage não volta com a releitura (a leitura só vê a
 * chave gravada). O texto não promete tela atualizada, e diz o que fazer.
 */
describe('mensagemDoErroDoProcesso · o PDF assinado que sumiu', () => {
	it('não diz que a tela foi atualizada, e manda pedir o arquivo ao corretor', () => {
		const texto = mensagemDoErroDoProcesso(new ErroDaApi(404, 'ASSINADO_INEXISTENTE'), 'genérica')
		expect(texto).not.toContain('atualizada')
		expect(texto).toContain('corretor')
	})
})

/** Task 33 (decidida pelo Gabriel em 12/10): o banco do envio, obrigatório, fica gravado no processo. */
describe('o banco do envio (task 33)', () => {
	const MANHA_33 = new Date('2026-09-29T09:00:00-03:00')
	it('vai no corpo, com o código da lista', () => {
		expect(corpoDoEnvio('CX-1', '29/09/2026', 'BANCO_DO_BRASIL', MANHA_33)).toEqual({
			corpo: { protocolo: 'CX-1', enviadoEm: MANHA_33.toISOString(), banco: 'BANCO_DO_BRASIL' },
		})
	})
	it('sem escolha, ou fora da lista, o erro fica no campo do banco', () => {
		for (const banco of ['', 'NUBANK'])
			expect(corpoDoEnvio('CX-1', '29/09/2026', banco, MANHA_33)).toEqual({
				erro: 'Escolha o banco para onde a documentação foi.',
				campo: 'banco',
			})
	})
	it('a lista é a da API, com a Caixa como padrão do diálogo', () => {
		expect(BANCOS.map(b => b.valor)).toEqual(['CAIXA', 'BANCO_DO_BRASIL', 'BRADESCO', 'ITAU', 'SANTANDER'])
		expect(BANCOS[0]).toEqual({ valor: 'CAIXA', rotulo: 'Caixa Econômica Federal' })
		expect(BANCO_PADRAO).toBe('CAIXA')
	})
	it('mexer no banco limpa o erro dele', () => {
		const comErro = {
			banco: '',
			protocolo: 'CX-1',
			data: '29/09/2026',
			erroNoCampo: { campo: 'banco' as const, texto: 'x' },
		}
		expect(editarEnvio(comErro, 'banco', 'CAIXA')).toEqual({
			banco: 'CAIXA',
			protocolo: 'CX-1',
			data: '29/09/2026',
		})
	})
})

/**
 * Review da #245 (seção 4 da `revisar-pr`, #174): o site sobe antes da API. A API de antes descarta o
 * `banco` do corpo, e a 0070 marcaria como Caixa o envio feito ao Banco do Brasil. O campo só aparece
 * quando a leitura da C02 traz a chave `banco`, o sinal de que a API no ar já grava.
 */
describe('o banco só com a API que o grava (review da #245)', () => {
	it('a leitura com a chave `banco` (mesmo nula, antes do envio) abre o diálogo com a Caixa', () => {
		expect(bancoInicialDoEnvio({ protocolo: null, enviadoEm: null, banco: null, bancoNome: null })).toBe(
			'CAIXA',
		)
	})
	it('a leitura sem a chave (a API de antes) abre sem banco', () => {
		expect(bancoInicialDoEnvio({ protocolo: null, enviadoEm: null })).toBeNull()
	})
	it('sem banco, o corpo vai como antes da task 33, sem a chave `banco`', () => {
		const MANHA_33 = new Date('2026-09-29T09:00:00-03:00')
		const pedido = corpoDoEnvio('CX-1', '29/09/2026', null, MANHA_33)
		expect(pedido).toEqual({ corpo: { protocolo: 'CX-1', enviadoEm: MANHA_33.toISOString() } })
		expect('banco' in (pedido as { corpo: object }).corpo).toBe(false)
	})
})
