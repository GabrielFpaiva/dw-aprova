import { describe, expect, it, mock } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub', useRouter: () => ({}) }))
const NovaNegociacaoStories = await import('./corretor/NovaNegociacao.stories')
const { NovaNegociacao } = await import('./corretor/NovaNegociacao')
const DisponibilidadeStories = await import('./correspondente/Disponibilidade.stories')
const { Disponibilidade } = await import('./correspondente/Disponibilidade')
const EquipeStories = await import('./gerente/Equipe.stories')
const { Equipe } = await import('./gerente/Equipe')

/**
 * Anexo B, itens 49 e 50: as telas descreviam a regra de antes da fase 1D. Hoje a negociação nasce
 * sem correspondente; quem o atribui é a sinalização "documentação anexada" do corretor
 * (`SinalizarDocumentacaoAnexada`), só o Gerente redistribui (`RedistribuirProcessos`), e iniciar a
 * negociação não manda notificação ao cliente — o app só mostra a etapa quando ele abre.
 */
describe('hub · a regra de atribuição do correspondente, como a API faz', () => {
	it('B07: iniciar a negociação não atribui correspondente nem notifica o cliente', () => {
		const props = NovaNegociacaoStories.Padrao.args as ComponentProps<typeof NovaNegociacao>
		const html = renderToStaticMarkup(<NovaNegociacao {...props} />)
		expect(html).not.toContain('Um correspondente é atribuído')
		expect(html).not.toContain('avisado no app')
		expect(html).toContain('documentação anexada')
	})

	it('C06: o correspondente entra na sinalização, e só o Gerente troca', () => {
		const props = DisponibilidadeStories.Padrao.args as ComponentProps<typeof Disponibilidade>
		const html = renderToStaticMarkup(<Disponibilidade {...props} />)
		expect(html).not.toContain('quando a unidade é bloqueada')
		expect(html).not.toContain('Corretor ou Gerente pode trocar')
		expect(html).toContain('documentação anexada')
		expect(html).toContain('Só o Gerente redistribui')
	})

	it('D03: o subtítulo da equipe diz quando o correspondente entra', () => {
		const props = EquipeStories.Padrao.args as ComponentProps<typeof Equipe>
		const html = renderToStaticMarkup(<Equipe {...props} />)
		expect(html).not.toContain('quando o imóvel vai para negociação')
		expect(html).toContain('documentação anexada')
	})
})
