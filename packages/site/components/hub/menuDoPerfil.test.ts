import { describe, expect, it } from 'bun:test'
import { itensDoMenuDePerfil } from './menuDoPerfil'

describe('hub · menu do perfil por papel', () => {
	it('o Gerente chega à auditoria, ao financeiro, às configurações e aos pedidos do titular pelo avatar (D02)', () => {
		expect(itensDoMenuDePerfil('GERENTE').map(i => [i.rotulo, i.href])).toEqual([
			['Auditoria', '/dwhub/auditoria'],
			['Financeiro', '/dwhub/financeiro'],
			['Metas e desempenho', '/dwhub/desempenho'],
			['Configurações', '/dwhub/regras'],
			['Pedidos do titular', '/dwhub/pedidos-do-titular'],
			['Meu perfil', '/dwhub/perfil'],
			['Alertas por e-mail', '/dwhub/alertas'],
		])
	})

	/** Task 92 (reunião de 08/10): todo papel informa o próprio WhatsApp no "Meu perfil". */
	it('corretor e correspondente cuidam do próprio perfil e dos próprios alertas', () => {
		expect(itensDoMenuDePerfil('CORRETOR').map(i => i.rotulo)).toEqual(['Meu perfil', 'Alertas por e-mail'])
		expect(itensDoMenuDePerfil('CORRESPONDENTE').map(i => i.rotulo)).toEqual([
			'Meu perfil',
			'Alertas por e-mail',
		])
	})

	it('o financeiro também: a fila dele é a navbar (task 69)', () => {
		expect(itensDoMenuDePerfil('FINANCEIRO').map(i => i.rotulo)).toEqual(['Meu perfil', 'Alertas por e-mail'])
	})
})
