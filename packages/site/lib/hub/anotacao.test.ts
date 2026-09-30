import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { PassoLinhaDoTempo } from '@/components/hub/LinhaDoTempo'
import {
	type AnotacaoLida,
	comAnotacoes,
	conferirAnotacao,
	mensagemDoErroDaAnotacao,
	normalizarAnotacao,
	TEXTO_DA_ANOTACAO,
} from './anotacao'
import { ErroDaApi } from './api'

const passo = (titulo: string, estado: PassoLinhaDoTempo['estado'], em: string | null) => ({
	passo: { titulo, detalhe: '—', estado },
	em: em ? new Date(em) : null,
})

const anotacao = (texto: string, em: string, papel = 'CORRETOR'): AnotacaoLida => ({
	id: texto,
	texto,
	em: new Date(em),
	autor: 'Marcos Silva',
	papel,
})

describe('anotação da linha do tempo (task 67)', () => {
	/** A regra da tela e a da API são uma só: o teste lê a entidade da API. */
	it('os limites são os da entidade Anotacao da API', () => {
		const fonte = readFileSync(
			join(import.meta.dir, '..', '..', '..', 'api', 'src', 'anotacao', 'entities', 'Anotacao.ts'),
			'utf-8',
		)
		const [, minimo, maximo] = fonte.match(/TEXTO_DA_ANOTACAO = \{ minimo: (\d+), maximo: (\d+) \}/) ?? []
		expect([Number(minimo), Number(maximo)]).toEqual([TEXTO_DA_ANOTACAO.minimo, TEXTO_DA_ANOTACAO.maximo])
	})

	it('normaliza como a API: pontas aparadas e espaços e quebras juntados', () => {
		expect(normalizarAnotacao('  Cliente   vai\n\nao cartório  ')).toBe('Cliente vai ao cartório')
	})

	it('conta depois de normalizar: 140 caracteres com espaço nas pontas cabem, 141 não', () => {
		expect(conferirAnotacao(`  ${'a'.repeat(140)}  `)).toEqual({ texto: 'a'.repeat(140) })
		expect(conferirAnotacao('a'.repeat(141))).toEqual({ erro: 'Use até 140 caracteres (tem 141).' })
	})

	/** Review independente da #179: a API (zod e `char_length`) conta pontos de código; um emoji é um. */
	it('conta pontos de código, como a API: um emoji é um caractere', () => {
		expect(conferirAnotacao('👍')).toEqual({ erro: 'Escreva a etapa (pelo menos 2 caracteres).' })
		expect(conferirAnotacao('👍'.repeat(140))).toEqual({ texto: '👍'.repeat(140) })
		expect(conferirAnotacao('👍'.repeat(141))).toEqual({ erro: 'Use até 140 caracteres (tem 141).' })
	})

	it('em branco ou com um caractere não envia', () => {
		expect(conferirAnotacao('   ')).toEqual({ erro: 'Escreva a etapa (pelo menos 2 caracteres).' })
		expect(conferirAnotacao(' a ')).toEqual({ erro: 'Escreva a etapa (pelo menos 2 caracteres).' })
	})

	describe('intercalar nas etapas pela data', () => {
		const passos = [
			passo('Interesse recebido', 'feito', '2026-09-01T12:00:00Z'),
			passo('Visita agendada', 'feito', '2026-09-05T12:00:00Z'),
			passo('Negociação iniciada', 'atual', '2026-09-10T12:00:00Z'),
			passo('Financiamento', 'futuro', null),
			passo('Contrato assinado', 'futuro', null),
		]

		it('cada anotação entra depois da última etapa alcançada antes dela, e antes das futuras', () => {
			const linha = comAnotacoes(passos, [
				anotacao('Cliente pediu para esperar', '2026-09-03T12:00:00Z'),
				anotacao('Banco pediu certidão', '2026-09-12T12:00:00Z', 'CORRESPONDENTE'),
			])

			expect(linha.map(p => p.titulo)).toEqual([
				'Interesse recebido',
				'Cliente pediu para esperar',
				'Visita agendada',
				'Negociação iniciada',
				'Banco pediu certidão',
				'Financiamento',
				'Contrato assinado',
			])
			expect(linha[4]).toMatchObject({
				anotacao: true,
				chave: 'anotacao:Banco pediu certidão',
				detalhe: '12/09 · Marcos Silva · correspondente',
			})
		})

		it('uma etapa pulada sem data não puxa a anotação para antes de uma etapa datada depois dela', () => {
			const linha = comAnotacoes(
				[
					passo('Interesse recebido', 'feito', '2026-09-01T12:00:00Z'),
					passo('Visita agendada', 'feito', null),
					passo('Negociação iniciada', 'atual', '2026-09-10T12:00:00Z'),
				],
				[anotacao('Depois da negociação', '2026-09-11T12:00:00Z')],
			)

			expect(linha.map(p => p.titulo)).toEqual([
				'Interesse recebido',
				'Visita agendada',
				'Negociação iniciada',
				'Depois da negociação',
			])
		})

		it('sem anotações (ou com a API de antes, que não as manda), a linha é a das etapas', () => {
			expect(comAnotacoes(passos, undefined).map(p => p.titulo)).toEqual(passos.map(p => p.passo.titulo))
			expect(comAnotacoes(passos, [])).toHaveLength(passos.length)
		})
	})

	it('negociação encerrada diz que a etapa não entra mais; o resto cai no texto comum', () => {
		expect(mensagemDoErroDaAnotacao(new ErroDaApi(409, 'NEGOCIACAO_ENCERRADA'))).toBe(
			'A negociação foi encerrada e não recebe mais etapas. Atualize a página.',
		)
		expect(mensagemDoErroDaAnotacao(new ErroDaApi(400, 'ENTRADA_INVALIDA'))).toBe(
			'Escreva a etapa com 2 a 140 caracteres.',
		)
		expect(mensagemDoErroDaAnotacao(new ErroDaApi(404, 'NEGOCIACAO_NAO_ENCONTRADA'))).toBe(
			'Esta negociação não existe mais. Atualize a página.',
		)
	})
})
