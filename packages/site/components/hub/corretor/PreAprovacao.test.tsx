import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { mockarNavegacao } from '@/lib/testes/navegacao'

mockarNavegacao({ pathname: '/dwhub/clientes/c1' })
const { EM_ANALISE, RECUSADA } = await import('./PreAprovacao.stories')
const { PreAprovacao } = await import('./PreAprovacao')
const { Cliente } = await import('../gerente/Cliente')
const { Padrao: A04 } = await import('../gerente/Cliente.stories')

const nada = () => {}
const ACOES = { aoVer: nada, aoConferir: nada, aoDevolver: nada, aoRecusar: nada, aoLiberar: nada }
const html = (p: Partial<Parameters<typeof PreAprovacao>[0]> = {}) =>
	renderToStaticMarkup(<PreAprovacao leitura={EM_ANALISE} {...ACOES} {...p} />)
const contar = (texto: string, trecho: string) => texto.split(trecho).length - 1

describe('hub · B16 pré-aprovação do app (y2F4k)', () => {
	it('cada documento aguardando tem Ver, Devolver e Aprovar; o devolvido, só Ver', () => {
		const h = html()
		expect(contar(h, '>Ver<')).toBe(4)
		expect(contar(h, '>Devolver<')).toBe(3)
		expect(contar(h, '>Aprovar<')).toBe(3)
		expect(h).toContain('Devolvido: a foto ficou cortada. O cliente reenvia pelo app.')
		expect(h).toContain('Enviada em 18/10')
		expect(h).toContain('Recusar a pré-aprovação')
	})

	it('o conferido pelo corretor sai com o selo "Conferido" e sem as ações de revisão', () => {
		const leitura = {
			...EM_ANALISE,
			documentos: EM_ANALISE.documentos.map(d =>
				d.id === 'rg' ? { ...d, conferidoPeloCorretorEm: new Date(2026, 9, 19) } : d,
			),
		}
		const h = html({ leitura })
		expect(h).toContain('>Conferido<')
		expect(contar(h, '>Aprovar<')).toBe(2)
	})

	it('quem não revisa (o Gerente) só vê; sem corretor, o subtítulo pede um e o pé oferece atribuir', () => {
		const h = html({
			leitura: { ...EM_ANALISE, podeRevisar: false, semCorretor: true },
			aoAtribuirCorretor: nada,
		})
		expect(h).not.toContain('>Aprovar<')
		expect(h).not.toContain('>Devolver<')
		expect(h).toContain('Atribua um corretor para revisar')
		expect(h).toContain('Atribuir corretor')
	})

	/** Task 119, C-D5: o WhatsApp do cliente no cabeçalho; a chave ausente (API velha) não diz nada. */
	describe('o WhatsApp do cliente', () => {
		it('com telefone, o botão leva ao wa.me do cliente, nomeado por ele', () => {
			const h = html()
			expect(h).toContain('href="https://wa.me/5583999124477"')
			expect(h).toContain('aria-label="WhatsApp de Ana Paula Santos"')
			expect(h).not.toContain('sem telefone cadastrado')
		})

		it('telefone nulo diz "sem telefone cadastrado", sem link', () => {
			const h = html({ leitura: { ...EM_ANALISE, telefone: null } })
			expect(h).toContain('sem telefone cadastrado')
			expect(h).not.toContain('wa.me')
		})

		it('sem a chave (a API ainda não publicou) não mostra nada', () => {
			const { telefone: _, ...semAChave } = EM_ANALISE
			expect('telefone' in semAChave).toBe(false)
			const h = html({ leitura: semAChave })
			expect(h).not.toContain('sem telefone cadastrado')
			expect(h).not.toContain('wa.me')
		})

		it('a recusada não leva o WhatsApp', () => {
			expect(html({ leitura: { ...RECUSADA, telefone: '83999124477' } })).not.toContain('wa.me')
		})
	})

	it('com uma linha em ação, as outras esperam', () => {
		const h = html({ ocupado: 'cr' })
		expect(contar(h, 'aria-busy="true"')).toBe(1)
		expect(contar(h, 'disabled=""')).toBe(4)
	})

	it('a recusada mostra a data, o motivo e, ao Gerente, o "Liberar depois da conversa" (RhGrt)', () => {
		const h = html({ leitura: RECUSADA })
		expect(h).toContain('Pré-aprovação recusada em 18/10')
		expect(h).toContain('Motivo: a renda informada')
		expect(h).toContain('>Recusada<')
		expect(h).toContain('Liberar depois da conversa')
		expect(html({ leitura: { ...RECUSADA, podeLiberar: false } })).not.toContain('Liberar depois da conversa')
	})

	it('fora da análise e da recusa, o bloco não aparece', () => {
		expect(html({ leitura: { ...EM_ANALISE, estado: 'CONTA_LIBERADA' } })).toBe('')
	})

	it('a ficha que espera a pré-aprovação apaga o "Iniciar negociação" e diz por quê, e o bloco vem antes das abas', () => {
		const h = renderToStaticMarkup(
			<Cliente
				{...(A04.args as Parameters<typeof Cliente>[0])}
				doCorretor
				esperaPreAprovacao
				preAprovacao={<PreAprovacao leitura={EM_ANALISE} {...ACOES} />}
			/>,
		)
		expect(h).toContain('espera a pré-aprovação')
		expect(h).toMatch(
			/<button[^>]*data-variante="apagado"[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*Iniciar negociação/,
		)
		const bloco = h.indexOf('aria-label="Pré-aprovação do app"')
		expect(bloco).toBeGreaterThan(-1)
		expect(bloco).toBeLessThan(h.indexOf('role="tablist"'))
	})
})
