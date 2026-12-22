import { describe, expect, it } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { mockarNavegacao } from '@/lib/testes/navegacao'

mockarNavegacao({ pathname: '/dwhub/financiamentos/documentos/d1' })
const { Padrao } = await import('./Documento.stories')
const { Documento } = await import('./Documento')

type Props = ComponentProps<typeof Documento>
const html = (args: unknown) => renderToStaticMarkup(<Documento {...(args as Props)} />)
const quantos = (h: string, texto: string) => h.split(texto).length - 1

/**
 * Task 86 (reunião de 08/10): o "Aprovar documento" aparecia duas vezes, na ação da navbar e no painel
 * Decisão. Fica só o do painel, junto do "Solicitar correção".
 */
describe('hub · C03 documento em revisão', () => {
	it('mostra um "Aprovar documento" só, no painel Decisão', () => {
		const h = html({ ...Padrao.args, aoAprovar: () => {} })

		expect(quantos(h, 'Aprovar documento')).toBe(1)
		expect(h).toContain('Solicitar correção')
	})

	it('já revisado, o único "Aprovar documento" fica desligado', () => {
		const h = html({ ...Padrao.args, podeDecidir: false, aoAprovar: () => {} })

		expect(quantos(h, 'Aprovar documento')).toBe(1)
		expect(h).toMatch(/<button[^>]*disabled[^>]*>(?:(?!<\/button>).)*Aprovar documento/)
	})

	/** A dica morava na ação da navbar que saiu: sem ela, o botão desligado não dizia por quê. */
	it('já revisado, o "Aprovar documento" diz por que está desligado', () => {
		const h = html({ ...Padrao.args, podeDecidir: false, aoAprovar: () => {} })

		expect(h).toMatch(
			/<button[^>]*title="Este documento já foi revisado"[^>]*>(?:(?!<\/button>).)*Aprovar documento/,
		)
	})

	it('aguardando revisão, sem a dica', () => {
		expect(html({ ...Padrao.args, aoAprovar: () => {} })).not.toContain('Este documento já foi revisado')
	})
})

/** Revisão da #441: a gerente revê o documento do processo sem correspondente, com o menu dela. */
describe('hub · C03 aberta pela gerente', () => {
	it('mostra o menu da gerente, e não o do correspondente', () => {
		const daGerente = html({ ...Padrao.args, daGerente: true })
		expect(daGerente).toContain('/dwhub/equipe')
		expect(html(Padrao.args)).not.toContain('/dwhub/equipe')
	})
})
