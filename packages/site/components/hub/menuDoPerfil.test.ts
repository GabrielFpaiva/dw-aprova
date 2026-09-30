import { describe, expect, it } from 'bun:test'
import { itensDoMenuDePerfil } from './menuDoPerfil'

describe('hub · menu do perfil por papel', () => {
	it('o Gerente chega à auditoria, às configurações e aos pedidos do titular pelo avatar (D02)', () => {
		expect(itensDoMenuDePerfil('GERENTE').map(i => [i.rotulo, i.href])).toEqual([
			['Auditoria', '/dwhub/auditoria'],
			['Configurações', '/dwhub/regras'],
			['Pedidos do titular', '/dwhub/pedidos-do-titular'],
			['Alertas por e-mail', '/dwhub/alertas'],
		])
	})

	it('corretor e correspondente só escolhem os próprios alertas', () => {
		expect(itensDoMenuDePerfil('CORRETOR').map(i => i.rotulo)).toEqual(['Alertas por e-mail'])
		expect(itensDoMenuDePerfil('CORRESPONDENTE').map(i => i.rotulo)).toEqual(['Alertas por e-mail'])
	})
})
