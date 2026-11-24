import { KeychainAccess, SecureStorage } from '@aparajita/capacitor-secure-storage'
import { cofreSeguro, type PluginSeguro } from './cofre'

type Armazenamento = {
	get(chave: string): Promise<unknown>
	set(
		chave: string,
		valor: string,
		converterData?: boolean,
		sync?: boolean,
		acesso?: KeychainAccess,
	): Promise<void>
	remove(chave: string): Promise<unknown>
}

/**
 * O plugin, gravando com acesso **depois do primeiro desbloqueio** e só neste aparelho. O padrão do plugin é
 * `whenUnlocked`: com o iPhone bloqueado o Keychain não abre, o plugin devolve `null` como se não houvesse sessão, e o
 * app voltava ao CPF (queixa de 24/11). Cada renovação regrava o refresh, então quem já entrou migra sozinho. No
 * Android o acesso é ignorado.
 */
export const pluginDoKeychain = (armazenamento: Armazenamento): PluginSeguro => ({
	get: chave => armazenamento.get(chave),
	set: (chave, valor) =>
		armazenamento.set(chave, valor, false, undefined, KeychainAccess.afterFirstUnlockThisDeviceOnly),
	remove: chave => armazenamento.remove(chave),
})

/** No Android o Keystore, no iPhone o Keychain, pelo plugin de armazenamento seguro (decisão 3 da frente 1). */
export const cofreNativo = cofreSeguro(pluginDoKeychain(SecureStorage))
