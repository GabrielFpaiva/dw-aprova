import { describe, expect, it } from 'bun:test'
import {
	acoesNaTela,
	complementosDasEtapas,
	corpoDaAtribuicao,
	dadosDoProcesso,
	detalheDaEtapa,
	type ProcessoLido,
} from './processo'

describe('hub · C02 cabeçalho do processo', () => {
	/** Achado do percurso de 29/09: "corretora … por ela" fixava o gênero de quem atende o cliente. */
	it('diz quem cuida do cliente sem fixar gênero', () => {
		const dados = dadosDoProcesso({ unidade: 'Reserva do Vale · T2 · 704', corretor: 'Marcos Lima' })
		expect(dados).toBe('Reserva do Vale · T2 · 704  ·  quem cuida do cliente é Marcos Lima')
		expect(dados).not.toMatch(/corretora|por ela/)
	})
})

/**
 * Task 48: a linha "Em análise" saía "18/09 · desde 18/09 · sem resposta há 3 dias": a data da etapa na
 * frente e a mesma data no complemento. O pen (Processo.stories) escreve só "desde 23/08 · sem resposta…".
 */
describe('hub · C02 a linha de cada etapa', () => {
	const EM = new Date('2026-09-18T09:00:00-03:00')

	it('em análise, atual: o complemento, sem a data repetida na frente', () => {
		expect(
			detalheDaEtapa(
				{ etapa: 'EM_ANALISE', estado: 'atual', em: EM },
				'desde 18/09 · sem resposta há 3 dias',
			),
		).toBe('desde 18/09 · sem resposta há 3 dias')
	})

	it('em análise, feita: só a data, como toda etapa feita', () => {
		expect(detalheDaEtapa({ etapa: 'EM_ANALISE', estado: 'feito', em: EM }, 'desde 18/09')).toBe('18/09')
	})

	it('as outras etapas seguem com a data na frente e o complemento depois', () => {
		expect(
			detalheDaEtapa({ etapa: 'DOCUMENTACAO_ENVIADA', estado: 'feito', em: EM }, 'protocolo 2026-0841'),
		).toBe('18/09 · protocolo 2026-0841')
		expect(detalheDaEtapa({ etapa: 'SIMULACAO', estado: 'futuro', em: null }, 'parcela')).toBe('—')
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

	/** Task 33: o banco do envio na linha da etapa, antes do protocolo. */
	it('documentação enviada: o banco e o protocolo; sem o banco (a API de antes), só o protocolo', () => {
		const comBanco = {
			...lido('EM_ANALISE', { desdeEm: null, ultimoRetornoEm: null }),
		}
		comBanco.complemento.envio = {
			protocolo: 'CX-123',
			enviadoEm: null,
			banco: 'BANCO_DO_BRASIL',
			bancoNome: 'Banco do Brasil',
		}
		expect(complementosDasEtapas(comBanco, AGORA).DOCUMENTACAO_ENVIADA).toBe(
			'Banco do Brasil · protocolo CX-123',
		)
		expect(
			complementosDasEtapas(lido('EM_ANALISE', { desdeEm: null, ultimoRetornoEm: null }), AGORA)
				.DOCUMENTACAO_ENVIADA,
		).toBe('protocolo 2026-0841')
	})

	/** Revisão da #441: o envio que a gerente registrou por fora vem com a data, sem protocolo e sem banco. */
	it('documentação enviada por fora, sem protocolo nem banco: diz que falta o protocolo, sem quebrar', () => {
		const porFora = lido('EM_ANALISE', { desdeEm: null, ultimoRetornoEm: null })
		porFora.complemento.envio = {
			protocolo: null,
			enviadoEm: new Date('2026-09-18T09:00:00-03:00'),
			banco: null,
			bancoNome: null,
		}
		expect(complementosDasEtapas(porFora, AGORA).DOCUMENTACAO_ENVIADA).toBe('sem protocolo')
	})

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

/** Segunda revisão da #441: a atribuição de uma tela velha trocava o correspondente que outra pessoa já tinha dado. */
describe('hub · C02 atribuir correspondente', () => {
	it('manda o correspondente que a tela via: nenhum', () => {
		expect(corpoDaAtribuicao('n1', 'c1')).toEqual({
			processoIds: ['n1'],
			destinoId: 'c1',
			correspondenteEsperadoId: null,
		})
	})
})
