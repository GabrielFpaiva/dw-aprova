import { describe, expect, it } from 'bun:test'
import { KeychainAccess } from '@aparajita/capacitor-secure-storage'
import { pluginDoKeychain } from './cofreNativo'

describe('pluginDoKeychain', () => {
	it('grava com acesso depois do primeiro desbloqueio: o Keychain trancado não some com a sessão', async () => {
		const acessos: unknown[] = []
		const plugin = pluginDoKeychain({
			get: async () => null,
			set: async (_chave, _valor, _converter, _sync, acesso) => {
				acessos.push(acesso)
			},
			remove: async () => true,
		})
		await plugin.set('dw.refresh', 'r1')
		expect(acessos).toEqual([KeychainAccess.afterFirstUnlockThisDeviceOnly])
	})
})
