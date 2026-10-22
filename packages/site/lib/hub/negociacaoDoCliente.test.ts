import { describe, expect, it } from 'bun:test'
import type { EtapaCliente } from '@/components/hub/etapas'
import { ErroDaApi } from './api'
import {
	acaoDeAbrirNegociacao,
	destinoDeAbrirNegociacao,
	destinoDepoisDoInteresse,
	destinoDeRegistrarInteresse,
	detalheDeAbrirNegociacao,
	leiturasDepoisDoInteresse,
	mensagemDeAbrirNegociacao,
	textoSemReleitura,
} from './negociacaoDoCliente'

const ID = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'

describe('destinoDeAbrirNegociacao', () => {
	/** Anexo B, item 22: a B16 oferecia abrir, e a API recusava com CREDITO_NAO_LIBERADO. */
	it.each<EtapaCliente>(['SEM_NEGOCIACAO', 'INTERESSE_RECEBIDO', 'UNIDADE_ESCOLHIDA'])(
		'com o crédito pendente, não oferece (%s)',
		etapa => {
			expect(destinoDeAbrirNegociacao(etapa, ID, true)).toBeNull()
		},
	)

	it('com a unidade escolhida, vai à B07 confirmar o interesse que já existe', () => {
		expect(destinoDeAbrirNegociacao('UNIDADE_ESCOLHIDA', ID)).toBe(`/dwhub/negociacoes/nova?cliente=${ID}`)
	})

	/** Teste de 28/09: o corretor abre direto, escolhendo a unidade, sem passar pelo funil. */
	it.each<EtapaCliente>(['SEM_NEGOCIACAO', 'INTERESSE_RECEBIDO', 'VISITA_AGENDADA'])(
		'antes da unidade escolhida (%s), vai à B10 escolher a unidade e abrir num passo',
		etapa => {
			expect(destinoDeAbrirNegociacao(etapa, ID)).toBe(`/dwhub/imoveis?cliente=${ID}&abrir=1`)
		},
	)

	it.each<EtapaCliente>([
		'NEGOCIACAO_INICIADA',
		'FINANCIAMENTO',
		'INCONFORME',
		'CONFORME',
		'CONTRATO_ASSINADO',
	])('não oferece com negociação viva (%s)', etapa => {
		expect(destinoDeAbrirNegociacao(etapa, ID)).toBeNull()
	})
})

describe('destinoDeAbrirNegociacao · com o único interesse vivo (106.4, C-A11)', () => {
	const EMP = '9d2c1b7e-3a4f-4c58-8b6a-1e2f3a4b5c6d'
	const vivo = { id: 'interesse-1', empreendimentoId: EMP, preferenciaAndar: 'ULTIMO' }

	it('sem preferência de andar no interesse, o destino leva só o empreendimento', () => {
		expect(
			destinoDeAbrirNegociacao('INTERESSE_RECEBIDO', ID, false, { ...vivo, preferenciaAndar: null }),
		).toBe(`/dwhub/imoveis?cliente=${ID}&abrir=1&empreendimento=${EMP}`)
	})

	it('sem o interesse (nulo, ou a chave ausente da API de antes), é o destino de hoje', () => {
		for (const sem of [null, undefined])
			expect(destinoDeAbrirNegociacao('INTERESSE_RECEBIDO', ID, false, sem)).toBe(
				`/dwhub/imoveis?cliente=${ID}&abrir=1`,
			)
	})

	it('com a unidade escolhida, a B07 abre já com o interesse marcado', () => {
		expect(destinoDeAbrirNegociacao('UNIDADE_ESCOLHIDA', ID, false, vivo)).toBe(
			`/dwhub/negociacoes/nova?cliente=${ID}&interesse=interesse-1`,
		)
	})

	it('o crédito pendente e a negociação viva continuam sem destino, com ou sem o interesse', () => {
		expect(destinoDeAbrirNegociacao('INTERESSE_RECEBIDO', ID, true, vivo)).toBeNull()
		expect(destinoDeAbrirNegociacao('UNIDADE_ESCOLHIDA', ID, true, vivo)).toBeNull()
		expect(destinoDeAbrirNegociacao('FINANCIAMENTO', ID, false, vivo)).toBeNull()
	})
})

/**
 * 106.4, decisão do P.O. de 22/10: "a negociação nasce direto, sem passar pela lista". Com o único interesse
 * vivo e o andar dele, o "Iniciar negociação" da B16 é a escrita (`POST /negociacoes/direta`); sem o andar, o
 * link para a B10 preparada; com zero ou vários interesses, o destino de antes.
 */
describe('acaoDeAbrirNegociacao (B16)', () => {
	const EMP = '9d2c1b7e-3a4f-4c58-8b6a-1e2f3a4b5c6d'
	const vivo = { id: 'interesse-1', empreendimentoId: EMP, preferenciaAndar: 'ULTIMO' }

	it.each<EtapaCliente>(['SEM_NEGOCIACAO', 'INTERESSE_RECEBIDO', 'VISITA_AGENDADA'])(
		'antes da escolha (%s), com o andar do interesse, abre direto com o empreendimento, o andar e o id dele',
		etapa => {
			// o id deixa a API conferir que ele ainda é o único vivo (review da #332)
			expect(acaoDeAbrirNegociacao(etapa, ID, false, vivo)).toEqual({
				tipo: 'abrir',
				pedido: {
					clienteId: ID,
					empreendimentoId: EMP,
					preferenciaAndar: 'ULTIMO',
					interesseId: 'interesse-1',
				},
			})
		},
	)

	it('sem o andar no interesse, leva à B10 preparada com o empreendimento primeiro', () => {
		expect(
			acaoDeAbrirNegociacao('INTERESSE_RECEBIDO', ID, false, { ...vivo, preferenciaAndar: null }),
		).toEqual({
			tipo: 'navegar',
			destino: `/dwhub/imoveis?cliente=${ID}&abrir=1&empreendimento=${EMP}`,
		})
	})

	it('sem o único interesse vivo (zero ou vários: nulo; a API de antes: ausente), a B10 sem nada preparado', () => {
		for (const sem of [null, undefined])
			expect(acaoDeAbrirNegociacao('INTERESSE_RECEBIDO', ID, false, sem)).toEqual({
				tipo: 'navegar',
				destino: `/dwhub/imoveis?cliente=${ID}&abrir=1`,
			})
	})

	it('com a unidade escolhida, continua a B07 com o interesse marcado, mesmo com o andar', () => {
		expect(acaoDeAbrirNegociacao('UNIDADE_ESCOLHIDA', ID, false, vivo)).toEqual({
			tipo: 'navegar',
			destino: `/dwhub/negociacoes/nova?cliente=${ID}&interesse=interesse-1`,
		})
	})

	it('o crédito pendente e a negociação viva não oferecem nada, com ou sem o andar', () => {
		expect(acaoDeAbrirNegociacao('INTERESSE_RECEBIDO', ID, true, vivo)).toBeNull()
		expect(acaoDeAbrirNegociacao('UNIDADE_ESCOLHIDA', ID, true, vivo)).toBeNull()
		expect(acaoDeAbrirNegociacao('FINANCIAMENTO', ID, false, vivo)).toBeNull()
		expect(acaoDeAbrirNegociacao('NEGOCIACAO_INICIADA', ID, false, null)).toBeNull()
	})
})

describe('detalheDeAbrirNegociacao (o texto do card "Iniciar a negociação" na B16)', () => {
	const pedido = {
		clienteId: ID,
		empreendimentoId: 'emp-1',
		preferenciaAndar: 'ULTIMO',
		interesseId: 'interesse-1',
	}

	it('abrindo direto (106.4), não há o que escolher: a negociação abre no imóvel do interesse', () => {
		expect(detalheDeAbrirNegociacao(false, { tipo: 'abrir', pedido })).toBe(
			'Abra a negociação no imóvel que o cliente escolheu.',
		)
	})

	it('levando à B10 ou à B07, ou sem ação, o texto de antes', () => {
		for (const acao of [{ tipo: 'navegar' as const, destino: '/dwhub/imoveis' }, null])
			expect(detalheDeAbrirNegociacao(false, acao)).toBe(
				'Escolha o imóvel e o andar com o cliente para começar.',
			)
	})

	it('com o crédito pendente, o lead que espera a liberação', () => {
		expect(detalheDeAbrirNegociacao(true, null)).toBe(
			'O lead do cliente ainda não foi liberado. A negociação abre depois da liberação, em Meus leads.',
		)
	})
})

/**
 * Revisão da 106.4 (P2 1): a releitura depois da recusa ou da falha depois do commit pode falhar, e a tela fica
 * com o dado de antes. O texto manda atualizar a página só nesse caso.
 */
describe('textoSemReleitura', () => {
	const FRASE = 'Atualize a página para ver a situação de agora.'

	it('relida, o texto fica como está', () => {
		expect(textoSemReleitura('Este cliente já tem uma negociação aberta.', true)).toBe(
			'Este cliente já tem uma negociação aberta.',
		)
	})

	it('sem a releitura, o texto ganha a frase', () => {
		expect(
			textoSemReleitura(
				'O pedido chegou ao servidor e pode já ter sido concluído. Confira a tela antes de tentar de novo.',
				false,
			),
		).toBe(
			`O pedido chegou ao servidor e pode já ter sido concluído. Confira a tela antes de tentar de novo. ${FRASE}`,
		)
	})

	it('o texto que já manda atualizar a página não repete o pedido: a frase toma o lugar', () => {
		expect(textoSemReleitura('A negociação mudou de etapa. Atualize a página.', false)).toBe(
			`A negociação mudou de etapa. ${FRASE}`,
		)
	})
})

describe('destinoDeRegistrarInteresse', () => {
	/** B16: o corretor registra o interesse escolhendo a unidade na B10, enquanto não há negociação. */
	it.each<EtapaCliente>(['SEM_NEGOCIACAO', 'INTERESSE_RECEBIDO', 'VISITA_AGENDADA', 'UNIDADE_ESCOLHIDA'])(
		'sem negociação viva (%s), vai à B10 escolher a unidade do interesse',
		etapa => {
			expect(destinoDeRegistrarInteresse(etapa, ID)).toBe(`/dwhub/imoveis?cliente=${ID}`)
		},
	)

	it.each<EtapaCliente>([
		'NEGOCIACAO_INICIADA',
		'FINANCIAMENTO',
		'INCONFORME',
		'CONFORME',
		'CONTRATO_ASSINADO',
	])('não oferece com negociação viva (%s)', etapa => {
		expect(destinoDeRegistrarInteresse(etapa, ID)).toBeNull()
	})
})

describe('destinoDepoisDoInteresse', () => {
	/** O interesse registrado na B10 volta ao cliente, onde ele aparece (jornada, unidade, aba). */
	it('volta ao detalhe do cliente', () => {
		expect(destinoDepoisDoInteresse(ID)).toBe(`/dwhub/clientes/${ID}`)
	})
})

describe('mensagemDeAbrirNegociacao (B10)', () => {
	/**
	 * Anexo B, item 22: o erro vinha por `window.alert`, e o FALHOU mandava "ver em Leads", onde ele não
	 * estava. Desde a task 58 a recusa é só do lead não liberado, que está em Meus leads.
	 */
	it('cada recusa tem o seu texto; a do lead não liberado manda a Meus leads', () => {
		expect(mensagemDeAbrirNegociacao(new ErroDaApi(409, 'CREDITO_NAO_LIBERADO'))).toBe(
			'O lead deste cliente ainda não foi liberado. A negociação abre depois da liberação, em Meus leads.',
		)
		expect(mensagemDeAbrirNegociacao(new ErroDaApi(409, 'UNIDADE_JA_EM_NEGOCIACAO'))).toBe(
			'Essa unidade acabou de sair do estoque. Escolha outra.',
		)
		expect(mensagemDeAbrirNegociacao(new ErroDaApi(409, 'CLIENTE_JA_NEGOCIA'))).toBe(
			'Este cliente já tem uma negociação aberta. Continue por ela, na página do cliente.',
		)
		expect(mensagemDeAbrirNegociacao(new ErroDaApi(409, 'VISITA_AGENDADA_EM_ABERTO'))).toBe(
			'Há uma visita agendada para esse imóvel. Conclua ou cancele a visita em Interesses antes de abrir.',
		)
		expect(mensagemDeAbrirNegociacao(new Error('rede'))).toBe(
			'Não foi possível abrir a negociação agora. Tente de novo.',
		)
	})
})

/**
 * 106.4: a B16 também chama `POST /negociacoes/direta` e usa o mesmo mapa. Cada código que a rota devolve
 * (`erros` em `negociacao/handlers/internal.ts`, na API) tem texto próprio: nenhum cai no "Tente de novo".
 */
describe('mensagemDeAbrirNegociacao · os códigos de POST /negociacoes/direta (B10 e B16)', () => {
	const GENERICA = 'Não foi possível abrir a negociação agora. Tente de novo.'
	it.each([
		[404, 'CLIENTE_NAO_ENCONTRADO'],
		[404, 'INTERESSE_NAO_ENCONTRADO'],
		[409, 'INTERESSE_JA_REGISTRADO'],
		[409, 'UNIDADE_INDISPONIVEL'],
		[409, 'EMPREENDIMENTO_SEM_VALOR'],
		[409, 'EMPREENDIMENTO_INDISPONIVEL'],
		[409, 'UNIDADE_JA_EM_NEGOCIACAO'],
		[409, 'CLIENTE_JA_NEGOCIA'],
		[409, 'CREDITO_NAO_LIBERADO'],
		[409, 'VISITA_AGENDADA_EM_ABERTO'],
		[409, 'INTERESSE_MUDOU'],
	])('%i %s tem texto próprio', (status, codigo) => {
		const texto = mensagemDeAbrirNegociacao(new ErroDaApi(status, codigo))
		expect(texto).not.toBe(GENERICA)
		expect(texto).not.toContain('Tente de novo')
	})

	/** Review da #332: o interesse que a B16 leu mudou em outra aba; o texto manda conferir, não repetir. */
	it('409 INTERESSE_MUDOU manda conferir a página antes de abrir', () => {
		expect(mensagemDeAbrirNegociacao(new ErroDaApi(409, 'INTERESSE_MUDOU'))).toBe(
			'O interesse do cliente mudou. Confira a página antes de abrir a negociação.',
		)
	})

	it('a falha depois do commit não convida a repetir', () => {
		expect(mensagemDeAbrirNegociacao(new ErroDaApi(500, 'AUDITORIA_NAO_REGISTRADA'))).toBe(
			'O pedido chegou ao servidor e pode já ter sido concluído. Confira a tela antes de tentar de novo.',
		)
	})
})

describe('mensagemDeAbrirNegociacao, a trava da pré-aprovação do app (task 29, frente 4, P5)', () => {
	it('a pré-aprovação pendente tem frase própria; o lead não liberado segue com a de antes', () => {
		const erro = new ErroDaApi(409, 'CREDITO_NAO_LIBERADO', { motivo: 'PRE_APROVACAO' })
		expect(mensagemDeAbrirNegociacao(erro)).toBe(
			'A pré-aprovação do cliente no app ainda não saiu. A negociação abre depois dela.',
		)
		expect(mensagemDeAbrirNegociacao(new ErroDaApi(409, 'CREDITO_NAO_LIBERADO'))).toContain('Meus leads')
	})
})

describe('leiturasDepoisDoInteresse', () => {
	/** Sem recarregar a página (N1), o detalhe lido antes mostraria o cliente sem o interesse novo. */
	it('relê o detalhe do cliente e a aba de interesses dele', () => {
		expect(leiturasDepoisDoInteresse(ID)).toEqual([
			`/hub/admin/clientes/${ID}`,
			`/hub/admin/clientes/${ID}/interesses`,
		])
	})
})

/** Task 93 (reunião de 08/10): sem unidade, o que recusa abrir é o empreendimento. */
describe('mensagemDeAbrirNegociacao sem unidade', () => {
	it('empreendimento fora da venda e prédio sem valor têm texto próprio', () => {
		expect(mensagemDeAbrirNegociacao(new ErroDaApi(409, 'EMPREENDIMENTO_INDISPONIVEL'))).toBe(
			'Esse empreendimento saiu da venda. Escolha outro.',
		)
		expect(mensagemDeAbrirNegociacao(new ErroDaApi(409, 'EMPREENDIMENTO_SEM_VALOR'))).toBe(
			'Este empreendimento está sem valor. Peça ao Gerente para informar o valor em Imóveis.',
		)
	})
})

describe('mensagemDeAbrirNegociacao, cliente e interesse fora da carteira (A6, A7)', () => {
	it('A6: CLIENTE_NAO_ENCONTRADO manda voltar a Clientes', () => {
		const texto = mensagemDeAbrirNegociacao(new ErroDaApi(404, 'CLIENTE_NAO_ENCONTRADO'))
		expect(texto).toBe('Este cliente não está mais na sua carteira. Volte a Clientes e atualize a página.')
		expect(texto).not.toBe('Não foi possível abrir a negociação agora. Tente de novo.')
	})

	it('A7: INTERESSE_NAO_ENCONTRADO manda atualizar a página do cliente', () => {
		const texto = mensagemDeAbrirNegociacao(new ErroDaApi(404, 'INTERESSE_NAO_ENCONTRADO'))
		expect(texto).toBe('Este interesse não está mais na sua carteira. Atualize a página do cliente.')
		expect(texto).not.toBe('Não foi possível abrir a negociação agora. Tente de novo.')
	})

	it('A29: INTERESSE_JA_REGISTRADO manda abrir de novo', () => {
		const texto = mensagemDeAbrirNegociacao(new ErroDaApi(409, 'INTERESSE_JA_REGISTRADO'))
		expect(texto).toBe('Este interesse acabou de ser registrado em outra tela. Tente abrir de novo.')
		expect(texto).not.toBe('Não foi possível abrir a negociação agora. Tente de novo.')
	})
})
