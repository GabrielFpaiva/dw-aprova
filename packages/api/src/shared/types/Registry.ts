import type { DependencyContainer } from 'tsyringe-neo'

export type RegistryToken = string | (abstract new (...args: never[]) => unknown)

export interface RegistryEntry {
	token: RegistryToken
	instance: new (...args: never[]) => unknown
}

export interface InstanceRegistry {
	mock: RegistryEntry[]
	integration: RegistryEntry[]
	real: RegistryEntry[]
}

export function registerAll(container: DependencyContainer, entries: RegistryEntry[]): void {
	for (const entry of entries) {
		// biome-ignore lint/suspicious/noExplicitAny: o container aceita token abstrato em runtime
		container.registerSingleton(entry.token as any, entry.instance as any)
	}
}
