import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { type Perfil, PerfilDoHubContext } from '@/lib/hub/perfil'
import { AvisoDoModoCorretor } from './AvisoDoModoCorretor'

function aviso(perfil: Partial<Perfil>) {
	const lido: Perfil = { id: 'g1', nome: 'Gabriela', papel: 'CORRETOR', ...perfil }
	return renderToStaticMarkup(
		<PerfilDoHubContext.Provider
			value={{ perfil: lido, carregando: false, erro: false, iniciais: 'GF', recarregar: () => {} }}
		>
			<AvisoDoModoCorretor />
		</PerfilDoHubContext.Provider>,
	)
}

/**
 * Task 124: o "Voltar ao modo gerente" saiu do menu do avatar. No modo, a gerente vê em toda tela que está nele, e
 * volta dali: as Configurações são de gerente, e no modo o `ExigePapel` não as abre.
 */
describe('hub · o aviso do modo corretor', () => {
	it('no modo, diz que ela está nele e oferece a volta', () => {
		const html = aviso({ podeAtuarComoCorretor: true, noModoCorretor: true })
		// uma região com nome, e não `role="status"`: está em toda tela do modo, e o status da tela ficaria ambíguo
		expect(html).toMatch(/^<section [^>]*aria-label="Aviso do modo corretor"/)
		expect(html).not.toContain('role="status"')
		expect(html).toContain('modo corretor')
		expect(html).toMatch(/<button[^>]*>.*Voltar ao modo gerente<\/button>/)
	})

	it('fora do modo, ou na API de antes sem o campo, nada aparece', () => {
		expect(aviso({ papel: 'GERENTE', podeAtuarComoCorretor: true, noModoCorretor: false })).toBe('')
		expect(aviso({})).toBe('')
	})
})
