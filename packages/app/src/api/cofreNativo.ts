import { SecureStorage } from '@aparajita/capacitor-secure-storage'
import { cofreSeguro } from './cofre'

/** No Android, o Keystore pelo plugin de armazenamento seguro (decisão 3 da frente 1). */
export const cofreNativo = cofreSeguro({
	get: chave => SecureStorage.get(chave),
	set: (chave, valor) => SecureStorage.set(chave, valor),
	remove: chave => SecureStorage.remove(chave),
})
