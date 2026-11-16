import { describe, expect, it } from 'bun:test'
import { arrasteFechaAFolha, itensDoMenuDePerfil } from './menuDoPerfil'

/**
 * Task 124: o grupo "Imobiliária" do menu do avatar, pelo papel. O "Meu perfil" não está no grupo: é o item de
 * destaque de todo papel, que o `MenuDePerfil` põe em cima. Os alertas por e-mail viraram seção do Meu perfil.
 */
describe('hub · menu do perfil por papel', () => {
	it('o Gerente chega à auditoria, ao financeiro, às metas e aos pedidos do titular (D02)', () => {
		expect(itensDoMenuDePerfil('GERENTE').map(i => [i.rotulo, i.href])).toEqual([
			['Auditoria', '/dwhub/auditoria'],
			['Financeiro', '/dwhub/financeiro'],
			['Metas e desempenho', '/dwhub/desempenho'],
			['Pedidos do titular', '/dwhub/pedidos-do-titular'],
		])
	})

	it('as Configurações saíram do menu: são a engrenagem da navbar (task 124)', () => {
		expect(itensDoMenuDePerfil('GERENTE').map(i => i.href)).not.toContain('/dwhub/regras')
	})

	it('corretor, correspondente e financeiro não têm o grupo da imobiliária', () => {
		for (const papel of ['CORRETOR', 'CORRESPONDENTE', 'FINANCEIRO'] as const)
			expect(itensDoMenuDePerfil(papel)).toEqual([])
	})

	it('"Alertas por e-mail" saiu do menu de todo papel', () => {
		for (const papel of ['GERENTE', 'CORRETOR', 'CORRESPONDENTE', 'FINANCEIRO'] as const)
			expect(itensDoMenuDePerfil(papel).map(i => i.href)).not.toContain('/dwhub/alertas')
	})
})

/** Task 124: no celular, a folha do menu fecha arrastada para baixo, como a gaveta fecha arrastada para cima. */
describe('hub · a folha do menu arrastada', () => {
	it('fecha a partir de 80 px para baixo', () => {
		expect(arrasteFechaAFolha(80)).toBe(true)
		expect(arrasteFechaAFolha(200)).toBe(true)
	})

	it('pouco, ou para cima, volta ao lugar', () => {
		expect(arrasteFechaAFolha(79)).toBe(false)
		expect(arrasteFechaAFolha(-120)).toBe(false)
	})
})
