import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { DigitadoDoForcar } from '@/lib/hub/forcarEtapa'
import { DialogoDeForcarEtapa } from './DialogoDeForcarEtapa'

const ID = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'

describe('hub · diálogo "Avançar para…" / "Voltar para…" da gerente (21/12)', () => {
	const dialogo = (
		digitado: Partial<DigitadoDoForcar> = {},
		props: Partial<Parameters<typeof DialogoDeForcarEtapa>[0]> = {},
	) =>
		renderToStaticMarkup(
			<DialogoDeForcarEtapa
				entidade="processo_caixa"
				id={ID}
				subtitulo="Ana · T2 · 704"
				direcao="AVANCAR"
				de="DOCUMENTOS_RECEBIDOS"
				destinos={['ANALISE_CREDITO', 'SIMULACAO', 'DOCUMENTACAO_ENVIADA']}
				digitado={{ para: '', motivo: '', resultadoDoCredito: '', ...digitado }}
				{...props}
			/>,
		)

	it('sem destino, o primário espera, e o texto diz que o corretor e o correspondente são avisados', () => {
		const html = dialogo()
		expect(html).toContain('Avançar para…')
		expect(html).toMatch(/<button[^>]*disabled[^>]*title="Escolha a etapa de destino."/)
		expect(html).toContain('O corretor e o correspondente do caso são avisados')
		expect(html).toContain('Documentação enviada')
	})

	it('com destino, mostra as feitas por fora e pede o motivo', () => {
		const html = dialogo({ para: 'DOCUMENTACAO_ENVIADA' })
		expect(html).toContain('Feitas por fora: Análise de crédito, Simulação, Aguardando assinatura.')
		expect(html).toMatch(/<button[^>]*disabled[^>]*title="Escreva o motivo."/)
		// mais à frente da análise, o crédito feito por fora é opcional
		expect(html).toContain('Análise de crédito feita por fora (opcional)')
	})

	it('com destino e motivo, o primário liga; na análise sem crédito, espera o resultado', () => {
		expect(dialogo({ para: 'SIMULACAO', motivo: 'Feito por fora' })).not.toMatch(
			/<button[^>]*disabled[^>]*>[^<]*<[^>]*>[^<]*Avançar etapa/,
		)
		expect(dialogo({ para: 'ANALISE_CREDITO', motivo: 'Feito por fora' })).toMatch(
			/<button[^>]*disabled[^>]*title="Escolha o resultado da análise de crédito feita por fora."/,
		)
	})

	it('a volta diz o que deixa de valer', () => {
		const html = dialogo(
			{ para: 'SIMULACAO' },
			{ direcao: 'VOLTAR', de: 'EM_ANALISE', destinos: ['SIMULACAO'], temCredito: true },
		)
		expect(html).toContain('Voltar para…')
		expect(html).toContain('Deixam de valer: Aguardando assinatura, Documentação enviada.')
		expect(html).toContain('nenhum arquivo nem histórico é apagado')
		expect(html).not.toContain('Análise de crédito feita por fora')
	})
})
