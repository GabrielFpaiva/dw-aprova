import { describe, expect, it } from 'bun:test'
import { Plus } from 'lucide-react'
import { navbarDoQuadro } from './TelaHub'

/**
 * A navbar do quadro do layout é a última que uma tela entregou. Na troca de rota, até a tela nova
 * entregar a dela (o `loading.tsx` da rota, o `ExigePapel` a caminho), a navbar da tela anterior
 * não pode agir: o botão verde dela faria a ação da tela que já saiu.
 */
describe('hub · a navbar do quadro na troca de rota', () => {
	const aoClicar = () => {}
	const navbar = {
		iniciais: 'GP',
		ativa: 'clientes' as const,
		acao: { rotulo: 'Novo cliente', icone: Plus, aoClicar },
	}

	it('na rota de quem a entregou, a navbar vale como veio', () => {
		expect(navbarDoQuadro({ navbar, rota: '/dwhub/clientes' }, '/dwhub/clientes')).toBe(navbar)
	})

	it('na rota seguinte, antes de a tela nova entregar a dela, a ação fica desligada', () => {
		const naTroca = navbarDoQuadro({ navbar, rota: '/dwhub/clientes' }, '/dwhub/clientes/1')
		expect(naTroca?.acao).toEqual({ rotulo: 'Novo cliente', icone: Plus, desabilitado: true })
		expect(naTroca?.iniciais).toBe('GP')
	})

	it('desligada na troca, a ação guarda o ícone do celular, para o botão flutuante não trocar de ícone', () => {
		const comIcone = { ...navbar, acao: { ...navbar.acao, iconeNoCelular: Plus } }
		const naTroca = navbarDoQuadro({ navbar: comIcone, rota: '/dwhub/clientes' }, '/dwhub/clientes/1')
		expect(naTroca?.acao?.iconeNoCelular).toBe(Plus)
	})

	it('sem navbar entregue, não há navbar (o quadro guarda o lugar)', () => {
		expect(navbarDoQuadro(null, '/dwhub')).toBeNull()
		expect(navbarDoQuadro({ navbar: null, rota: '/dwhub' }, '/dwhub/clientes')).toBeNull()
	})
})
