import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ErroDaApi } from './api'
import { textoGeralDaAcao } from './falhas'
import {
	erroDoLimite,
	LIMITE_DO_COMPLEMENTO,
	LIMITE_DO_TEXTO,
	LIMITE_DO_TEXTO_DA_RESPOSTA,
	mensagemDoErroDoPedido,
	mensagemDoRegistroDoPedido,
} from './pedidoDoTitular'

const ACIMA_DO_LIMITE = 'O texto passou do limite de caracteres. Encurte e envie de novo.'

describe('hub · A16 os erros da exclusão do lead sem cliente (D-35)', () => {
	it('outro pedido em aberto e titular apagado têm texto próprio', () => {
		expect(mensagemDoErroDoPedido(new ErroDaApi(409, 'OUTRO_PEDIDO_ABERTO'), 'resposta')).toBe(
			'Este lead tem um pedido de cópia, correção ou compartilhamento em aberto. Responda ou recuse esse pedido antes: a eliminação apaga o lead.',
		)
		expect(mensagemDoErroDoPedido(new ErroDaApi(409, 'TITULAR_APAGADO'))).toBe(
			'O titular deste pedido foi apagado: não há mais a quem mandar.',
		)
	})
})

describe('hub · A16 o erro de uma ação do pedido do titular', () => {
	/** Task 101, A20: o 400 do zod caía no "Não foi possível concluir. Tente de novo.", e repetir dá o mesmo 400. */
	it.each(['pausa', 'resposta', 'recusa', 'comentarios'])(
		'na ação de texto %s, a entrada inválida diz que o texto passou do limite',
		acao => {
			expect(mensagemDoErroDoPedido(new ErroDaApi(400, 'ENTRADA_INVALIDA'), acao)).toBe(ACIMA_DO_LIMITE)
		},
	)

	/** Na correção, o 400 é e-mail, telefone ou nome fora do formato: "passou do limite" mandaria encurtar à toa. */
	it('na correção, a entrada inválida não fala em limite de caracteres', () => {
		expect(mensagemDoErroDoPedido(new ErroDaApi(400, 'ENTRADA_INVALIDA'), 'correcao')).not.toBe(
			ACIMA_DO_LIMITE,
		)
	})

	it('o código do mapa continua com o texto dele', () => {
		expect(mensagemDoErroDoPedido(new ErroDaApi(422, 'COPIA_EXPIRADA'), 'resposta')).toBe(
			'A cópia expirou. Gere de novo antes de continuar.',
		)
	})

	it('o 403 de papel vem pelo texto geral', () => {
		const erro = new ErroDaApi(403, 'NAO_AUTORIZADO')
		expect(mensagemDoErroDoPedido(erro, 'pausa')).toBe(textoGeralDaAcao(erro) as string)
	})
})

describe('hub · A15.1 o erro ao registrar o pedido do titular', () => {
	/** Task 101, A21: o mapa próprio não passava pelo texto geral, e o "Tente de novo" registrava o pedido em dobro. */
	/** 2ª revisão da PR E (A21): o texto manda fechar e conferir a lista, que é onde o pedido aparece. */
	it.each([
		[500, 'SAIDA_INVALIDA'],
		[500, 'AUDITORIA_NAO_REGISTRADA'],
	] as const)('o %i %s depois do commit manda conferir a lista, sem tentar de novo', (status, codigo) => {
		expect(mensagemDoRegistroDoPedido(new ErroDaApi(status, codigo))).toBe(
			'O pedido chegou ao servidor e pode já ter sido registrado. Feche e confira a lista antes de registrar de novo.',
		)
	})

	it('o 403 de papel vem pelo texto geral', () => {
		const erro = new ErroDaApi(403, 'NAO_AUTORIZADO')
		expect(mensagemDoRegistroDoPedido(erro)).toBe(textoGeralDaAcao(erro) as string)
	})

	it('o código do mapa continua com o texto dele', () => {
		expect(mensagemDoRegistroDoPedido(new ErroDaApi(422, 'RECEBIDO_EM_NO_FUTURO'))).toBe(
			'A data do pedido não pode ser futura.',
		)
	})

	it('a falha antes do commit ainda deixa tentar de novo', () => {
		expect(mensagemDoRegistroDoPedido(new ErroDaApi(500, 'ERRO_INESPERADO'))).toBe(
			'Não foi possível registrar. Tente de novo.',
		)
	})
})

/**
 * Os usecases da API puxam o banco e os aliases dela, que o site não carrega: o limite sai do texto do
 * zod no arquivo da API, na linha do campo, e não de um literal repetido aqui.
 */
function limiteNaApi(arquivo: string, campo: RegExp): number {
	const fonte = readFileSync(join(import.meta.dir, '../../../api/src/titular/usecases', arquivo), 'utf8')
	const achado = fonte.split(/\r?\n/).find(linha => campo.test(linha))
	const max = achado?.match(/\.max\((\d+)\)/)
	if (!max) throw new Error(`o limite de ${campo} não está em ${arquivo}`)
	return Number(max[1])
}

describe('hub · A16 os limites dos campos são os do zod da API', () => {
	it('descrição, pausa e comentário: `TextoSchema` (titular/usecases/carregarPedido.ts)', () => {
		expect(LIMITE_DO_TEXTO).toBe(limiteNaApi('carregarPedido.ts', /export const TextoSchema =/))
	})
	it('resposta e texto da recusa: ResponderPedido.ts e RecusarPedido.ts', () => {
		expect(LIMITE_DO_TEXTO_DA_RESPOSTA).toBe(limiteNaApi('ResponderPedido.ts', /^\s*texto:/))
		expect(LIMITE_DO_TEXTO_DA_RESPOSTA).toBe(limiteNaApi('RecusarPedido.ts', /^\s*texto:/))
	})
	it('complemento da recusa: RecusarPedido.ts', () => {
		expect(LIMITE_DO_COMPLEMENTO).toBe(limiteNaApi('RecusarPedido.ts', /^\s*complemento:/))
	})
})

describe('hub · A16 o aviso de limite conta o texto aparado, como a API', () => {
	it('no limite ou abaixo não há aviso', () => {
		expect(erroDoLimite('a'.repeat(5000), 5000)).toBeUndefined()
		expect(erroDoLimite('', 5000)).toBeUndefined()
	})
	it('espaço nas pontas não conta: a API faz trim antes do max', () => {
		expect(erroDoLimite(`  ${'a'.repeat(2000)}  \n`, 2000)).toBeUndefined()
	})
	it('acima do limite diz o número, com ponto de milhar', () => {
		expect(erroDoLimite('a'.repeat(5001), 5000)).toBe(
			'Passou do limite de 5.000 caracteres. Encurte o texto.',
		)
		expect(erroDoLimite('a'.repeat(1001), 1000)).toContain('1.000')
	})
})
