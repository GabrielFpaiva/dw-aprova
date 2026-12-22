import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { type DigitadoDoForcar, digitadoVazio } from '@/lib/hub/forcarEtapa'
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
				avisados={['CORRETOR', 'CORRESPONDENTE']}
				digitado={{ ...digitadoVazio(), ...digitado }}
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

	it('diz só quem é avisado: sem correspondente, só o corretor; sem ninguém, nada (revisão da #441)', () => {
		const soCorretor = dialogo({}, { avisados: ['CORRETOR'] })
		expect(soCorretor).toContain('O corretor do caso é avisado, com o motivo.')
		expect(soCorretor).not.toContain('correspondente do caso')
		expect(dialogo({}, { avisados: [] })).not.toContain('avisad')
	})

	it('o destino que passa pelo envio sem envio registrado oferece o protocolo, opcional, e não pede data nem banco (revisão da #441)', () => {
		const props = {
			de: 'SIMULACAO',
			destinos: ['DOCUMENTACAO_ENVIADA'],
			pedemEnvio: ['DOCUMENTACAO_ENVIADA'],
		}
		const html = dialogo({ para: 'DOCUMENTACAO_ENVIADA', motivo: 'por fora' }, props)
		expect(html).toContain('Protocolo do envio (opcional)')
		expect(html).toContain('registrado com a data de agora')
		expect(html).not.toContain('Data do envio')
		expect(html).not.toContain('>Banco<')
		// sem protocolo, o primário liga
		expect(html).not.toMatch(/<button[^>]*disabled[^>]*>[^<]*<[^>]*>[^<]*Avançar etapa/)
		// sem o envio a gravar (já registrado), o campo não aparece
		expect(dialogo({ para: 'DOCUMENTACAO_ENVIADA' }, { ...props, pedemEnvio: [] })).not.toContain(
			'Protocolo do envio',
		)
	})
})
