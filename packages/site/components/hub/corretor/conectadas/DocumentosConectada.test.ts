import { describe, expect, it, mock } from 'bun:test'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub/clientes/c1', useRouter: () => ({}) }))
const { detalheDaLinha, linhaDaVaga, linhaDoGerente } = await import('./DocumentosConectada')

type Item = Parameters<typeof linhaDoGerente>[0]
const ATIVA = 'n-ativa'
const documento = (
	parcial: Partial<NonNullable<Item['documento']>> = {},
): NonNullable<Item['documento']> => ({
	id: 'd1',
	negociacaoId: ATIVA,
	situacao: 'AGUARDANDO_REVISAO',
	nomeArquivo: 'rg.pdf',
	origem: 'HUB',
	revisadoPorNome: null,
	revisadoEm: null,
	motivoDevolucao: null,
	enviadoEm: new Date('2026-10-01T12:00:00Z'),
	...parcial,
})
const item = (doc: Item['documento']): Item => ({
	tipo: 'RG_CPF',
	documento: doc,
	acesso: doc ? { alcanca: true, porque: 'GERENTE' } : null,
	acessoTerminaEm: null,
})

/** Alterações de 01/10: o Gerente anexa, na negociação viva do cliente (review da #201). */
describe('a linha da aba Documentos na visão do Gerente', () => {
	it('oferece anexar o que falta e o devolvido, com negociação viva', () => {
		expect(linhaDoGerente(item(null), 0, ATIVA).acao).toBe('Anexar')
		expect(linhaDoGerente(item(documento({ situacao: 'DEVOLVIDO' })), 0, ATIVA).acao).toBe('Anexar')
		// o envio que não terminou: anexar de novo abandona o preso (`IniciarAnexo`)
		expect(linhaDoGerente(item(documento({ situacao: 'ENVIANDO' })), 0, ATIVA).acao).toBe('Anexar')
	})

	/** Segunda review da #201: o da negociação anterior é histórico; a vaga da ativa é outra linha. */
	it('o documento da negociação anterior segue abrindo, sem "Anexar" por cima', () => {
		expect(
			linhaDoGerente(item(documento({ negociacaoId: 'n-anterior', situacao: 'APROVADO' })), 0, ATIVA).acao,
		).toBe('Abrir')
	})

	it('sem negociação viva, não oferece anexar (a API recusaria), e o devolvido segue abrindo', () => {
		expect(linhaDoGerente(item(null), 0, null).acao).toBeUndefined()
		expect(linhaDoGerente(item(documento({ situacao: 'DEVOLVIDO' })), 0, null).acao).toBe('Abrir')
	})

	it('o documento que existe segue com "Abrir", e o em revisão não pede anexo', () => {
		expect(linhaDoGerente(item(documento({ situacao: 'APROVADO' })), 0, ATIVA).acao).toBe('Abrir')
		expect(linhaDoGerente(item(documento()), 0, ATIVA).acao).toBe('Abrir')
	})
})

/** Segunda review da #201: com o Gerente anexando, a linha diz quem anexou, e "você" só para quem foi. */
describe('quem anexou, na frase da linha', () => {
	const RAFAEL = 'u-rafael'
	const doHub = (extra: Partial<NonNullable<Item['documento']>>) =>
		item(documento({ origem: 'HUB', ...extra }))

	it('o corretor lê "por você" no que ele anexou, e o nome no que outro anexou', () => {
		expect(
			detalheDaLinha(doHub({ anexadoPor: RAFAEL, anexadoPorNome: 'Rafael Lima' }), false, RAFAEL),
		).toContain('anexado por você')
		expect(
			detalheDaLinha(doHub({ anexadoPor: 'u-gerente', anexadoPorNome: 'Gabriel Paiva' }), false, RAFAEL),
		).toContain('anexado por Gabriel Paiva')
	})

	it('o Gerente lê o nome de quem anexou, e não "pelo corretor"', () => {
		const linha = linhaDoGerente(
			doHub({ anexadoPor: RAFAEL, anexadoPorNome: 'Rafael Lima' }),
			0,
			ATIVA,
			'u-gerente',
		)
		expect(linha.detalhe).toContain('anexado por Rafael Lima')
		expect(linha.detalhe).not.toContain('pelo corretor')
	})

	it('sem o nome (a API de antes), o corretor segue com "por você" e o Gerente lê "no Hub"', () => {
		expect(detalheDaLinha(doHub({}), false, RAFAEL)).toContain('anexado por você')
		expect(linhaDoGerente(doHub({}), 0, ATIVA, 'u-gerente').detalhe).toContain('anexado no Hub')
	})
})

type Vaga = Parameters<typeof linhaDaVaga>[0]
const vaga = (doc: Item['documento'], negociacaoId = ATIVA): Vaga => ({
	id: 'v1',
	nome: 'Declaração do empregador',
	descricao: 'Com o salário de setembro',
	negociacaoId,
	pedidoPorNome: 'Rodrigo Caldas',
	pedidoEm: new Date('2026-10-08T12:00:00-03:00'),
	documento: doc,
	acesso: doc ? { alcanca: true, porque: 'NEGOCIACAO_ABERTA' } : null,
	acessoTerminaEm: null,
})

/** Task 89: o documento personalizado, pedido ou anexado, com o nome que alguém deu a ele. */
describe('a linha do documento personalizado na B09', () => {
	it('o pedido pendente diz o que pedir e oferece anexar na negociação ativa', () => {
		const linha = linhaDaVaga(vaga(null), ATIVA)

		expect(linha).toMatchObject({
			chave: 'vaga:v1',
			tipo: 'vaga:v1',
			nome: 'Declaração do empregador',
			situacao: 'PENDENTE',
			acao: 'Anexar',
		})
		expect(linha.detalhe).toBe('Com o salário de setembro · pedido por Rodrigo Caldas em 08/10')
	})

	it('anexado, abre; devolvido, anexa de novo; o envio preso volta a pedir', () => {
		expect(linhaDaVaga(vaga(documento()), ATIVA)).toMatchObject({ situacao: 'EM_REVISAO', acao: 'Abrir' })
		expect(
			linhaDaVaga(vaga(documento({ situacao: 'DEVOLVIDO', motivoDevolucao: 'Sem assinatura' })), ATIVA),
		).toMatchObject({
			situacao: 'CORRIGIR',
			acao: 'Anexar',
			detalhe: 'Devolvido: Sem assinatura',
		})
		expect(linhaDaVaga(vaga(documento({ situacao: 'ENVIANDO' })), ATIVA)).toMatchObject({
			situacao: 'PENDENTE',
			acao: 'Anexar',
		})
	})

	it('da negociação encerrada, o arquivo abre, e não há onde anexar', () => {
		expect(linhaDaVaga(vaga(documento({ situacao: 'APROVADO' }), 'n-anterior'), ATIVA).acao).toBe('Abrir')
		expect(linhaDaVaga(vaga(documento({ situacao: 'DEVOLVIDO' }), 'n-anterior'), ATIVA).acao).toBe('Abrir')
		expect(linhaDaVaga(vaga(null), null).acao).toBeUndefined()
	})
})

/** Task 97: quem pediu, ou o Gerente, cancela o pedido sem arquivo; a API diz quando (`podeCancelar`). */
describe('o "Cancelar pedido" na linha do documento personalizado', () => {
	it('com podeCancelar, o pedido pendente oferece cancelar ao lado do anexar', () => {
		expect(linhaDaVaga({ ...vaga(null), podeCancelar: true }, ATIVA)).toMatchObject({
			acao: 'Anexar',
			acaoSecundaria: 'Cancelar pedido',
		})
	})

	it('sem podeCancelar (de outra pessoa, com arquivo, ou a API de antes), nada de cancelar', () => {
		expect(linhaDaVaga({ ...vaga(null), podeCancelar: false }, ATIVA).acaoSecundaria).toBeUndefined()
		expect(linhaDaVaga(vaga(null), ATIVA).acaoSecundaria).toBeUndefined()
	})

	it('o Gerente (somente leitura) também cancela', () => {
		expect(linhaDaVaga({ ...vaga(null), podeCancelar: true }, ATIVA, true).acaoSecundaria).toBe(
			'Cancelar pedido',
		)
	})
})
