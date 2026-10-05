import { describe, expect, it, mock } from 'bun:test'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub/clientes/c1', useRouter: () => ({}) }))
const { linhaDoGerente } = await import('./DocumentosConectada')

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
		expect(
			linhaDoGerente(item(documento({ negociacaoId: 'n-anterior', situacao: 'APROVADO' })), 0, ATIVA).acao,
		).toBe('Anexar')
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
