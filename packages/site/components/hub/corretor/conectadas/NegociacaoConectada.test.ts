import { describe, expect, it } from 'bun:test'
import { TITULO_DO_PASSO } from '../../gerente/conectadas/jornada'
import {
	autoriaDaCorrecao,
	autoriaDaPendencia,
	desdeAAtualizacao,
	tituloDoPasso,
} from './NegociacaoConectada'

const AGORA = new Date('2026-09-29T12:00:00Z')
const ONTEM = new Date('2026-09-28T12:00:00Z')
const HA_TRES_DIAS = new Date('2026-09-26T12:00:00Z')

describe('hub · B08 quem pediu e quando, como numa frase', () => {
	/** Item de textos do anexo B: "Criada por o correspondente há 1 d". */
	it('a pendência com autor diz o nome dele', () => {
		expect(autoriaDaPendencia('Rodrigo Caldas', ONTEM, AGORA)).toBe('Criada por Rodrigo Caldas há 1 dia')
	})

	it('a pendência sem autor contrai "pelo correspondente"', () => {
		expect(autoriaDaPendencia(null, HA_TRES_DIAS, AGORA)).toBe('Criada pelo correspondente há 3 dias')
	})

	it('a correção pedida escreve o dia por extenso', () => {
		expect(autoriaDaCorrecao(ONTEM, AGORA)).toBe('Pedida pelo correspondente há 1 dia')
	})

	it('a última atualização junta o dia e a espera por extenso', () => {
		expect(desdeAAtualizacao(HA_TRES_DIAS, AGORA)).toBe('26/09 · há 3 dias')
	})
})

describe('hub · B08 os títulos dos passos da jornada', () => {
	it('são os mesmos da jornada do Gerente', () => {
		for (const [passo, titulo] of Object.entries(TITULO_DO_PASSO)) expect(tituloDoPasso(passo)).toBe(titulo)
	})

	it('um passo desconhecido aparece cru, sem quebrar a tela', () => {
		expect(tituloDoPasso('PASSO_NOVO')).toBe('PASSO_NOVO')
	})
})
