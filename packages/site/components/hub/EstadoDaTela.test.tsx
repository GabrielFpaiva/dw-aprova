import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { ErroDaApi } from '@/lib/hub/api'
import { EstadoDaTela, EstadoNaAba, EstadoSemPerfil } from './EstadoDaTela'

describe('hub · EstadoDaTela', () => {
	/** G03: "nunca troca a tela inteira: só o corpo vira esqueleto". */
	it('carregando, a navbar fica e só o corpo vira esqueleto', () => {
		const html = renderToStaticMarkup(<EstadoDaTela navbar={{ iniciais: 'GP' }} />)
		expect(html).toContain('data-slot="navbar"')
		expect(html).toContain('data-slot="esqueleto"')
		expect(html).toContain('role="status"')
		expect(html).toContain('Carregando')
		expect(html).not.toContain('role="alert"')
	})
	it('com erro, avisa e não desenha esqueleto', () => {
		const html = renderToStaticMarkup(<EstadoDaTela navbar={{ iniciais: 'GP' }} erro={new Error('x')} />)
		expect(html).toContain('role="alert"')
		expect(html).toContain('Não foi possível carregar esta tela')
		expect(html).not.toContain('data-slot="esqueleto"')
	})
})

/** Anexo B, item 44: só a falha passageira oferece "Tentar de novo". */
describe('hub · EstadoDaTela pelo motivo da falha', () => {
	it('403 diz que falta permissão, sem "Tentar de novo"', () => {
		const html = renderToStaticMarkup(
			<EstadoDaTela navbar={{ iniciais: 'GP' }} erro={new ErroDaApi(403, 'NAO_AUTORIZADO')} />,
		)
		expect(html).toContain('Você não tem permissão para ver esta tela.')
		expect(html).not.toContain('Tentar de novo')
	})

	it('404 diz que não encontrou, sem "Tentar de novo"', () => {
		const html = renderToStaticMarkup(
			<EstadoDaTela navbar={{ iniciais: 'GP' }} erro={new ErroDaApi(404, 'NEGOCIACAO_NAO_ENCONTRADA')} />,
		)
		expect(html).toContain('Não encontramos')
		expect(html).not.toContain('Tentar de novo')
	})

	it('5xx mantém o "Tentar de novo"', () => {
		const html = renderToStaticMarkup(
			<EstadoDaTela navbar={{ iniciais: 'GP' }} erro={new ErroDaApi(500, 'ERRO_INESPERADO')} />,
		)
		expect(html).toContain('Tentar de novo')
	})

	it('na aba, 403 também não oferece "Tentar de novo"', () => {
		const html = renderToStaticMarkup(<EstadoNaAba erro={new ErroDaApi(403, 'NAO_AUTORIZADO')} />)
		expect(html).toContain('permissão')
		expect(html).not.toContain('Tentar de novo')
	})

	it('sem perfil, oferece "Sair" ao lado do "Tentar de novo"', () => {
		const html = renderToStaticMarkup(<EstadoSemPerfil erro />)
		expect(html).toContain('Tentar de novo')
		expect(html).toContain('Sair')
	})
})
