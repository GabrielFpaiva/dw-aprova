import { describe, expect, it } from 'bun:test'
import { acoesNaTela, complementosDasEtapas, dadosDoProcesso, type ProcessoLido } from './processo'

describe('hub · C02 cabeçalho do processo', () => {
	/** Achado do percurso de 29/09: "corretora … por ela" fixava o gênero de quem atende o cliente. */
	it('diz quem cuida do cliente sem fixar gênero', () => {
		const dados = dadosDoProcesso({ unidade: 'Reserva do Vale · T2 · 704', corretor: 'Marcos Lima' })
		expect(dados).toBe('Reserva do Vale · T2 · 704  ·  quem cuida do cliente é Marcos Lima')
		expect(dados).not.toMatch(/corretora|por ela/)
	})
})

describe('hub · C02 complemento das etapas', () => {
	const AGORA = new Date('2026-09-29T15:00:00-03:00')
	const lido = (etapa: ProcessoLido['processo']['etapa'], analise: ProcessoLido['complemento']['analise']) =>
		({
			processo: { etapa },
			complemento: {
				documentos: { quantidade: 4, ultimoAnexadoPor: null },
				simulacao: null,
				envio: { protocolo: '2026-0841', enviadoEm: null },
				analise,
			},
		}) as ProcessoLido

	/** Achado do percurso de 29/09: "sem resposta há 0 dias" no dia em que entrou em análise. */
	it('em análise desde hoje: "sem resposta desde hoje"', () => {
		const c = complementosDasEtapas(
			lido('EM_ANALISE', { desdeEm: new Date('2026-09-29T09:00:00-03:00'), ultimoRetornoEm: null }),
			AGORA,
		)
		expect(c.EM_ANALISE).toBe('desde 29/09 · sem resposta desde hoje')
	})

	it('em análise, conta do último retorno', () => {
		const c = complementosDasEtapas(
			lido('EM_ANALISE', {
				desdeEm: new Date('2026-09-18T09:00:00-03:00'),
				ultimoRetornoEm: new Date('2026-09-26T09:00:00-03:00'),
			}),
			AGORA,
		)
		expect(c.EM_ANALISE).toBe('desde 18/09 · sem resposta há 3 dias')
	})

	/** P2 do mesmo percurso: depois da análise, o "sem resposta há N dias" crescia para sempre. */
	it('fora de análise, o "sem resposta" some', () => {
		const analise = { desdeEm: new Date('2026-09-18T09:00:00-03:00'), ultimoRetornoEm: null }
		expect(complementosDasEtapas(lido('CONFORME', analise), AGORA).EM_ANALISE).toBe('desde 18/09')
		expect(complementosDasEtapas(lido('INCONFORME', analise), AGORA).EM_ANALISE).toBe('desde 18/09')
	})
})

/**
 * Review da #219 (Codex): o "Baixar formulário assinado" que respondeu `ASSINADO_INEXISTENTE` sai da tela.
 * A releitura não o tira, porque a API oferece a ação pela chave gravada, não pelo arquivo no storage.
 */
describe('hub · C02 ações na tela', () => {
	it('sem o PDF assinado no storage, o baixar sai; o resto fica', () => {
		expect(acoesNaTela(['REGISTRAR_ENVIO', 'BAIXAR_ASSINADO'], true)).toEqual(['REGISTRAR_ENVIO'])
		expect(acoesNaTela(['REGISTRAR_ENVIO', 'BAIXAR_ASSINADO'], false)).toEqual([
			'REGISTRAR_ENVIO',
			'BAIXAR_ASSINADO',
		])
	})
})
