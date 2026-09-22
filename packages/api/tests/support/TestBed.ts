import { DespachoDeNotificacoes, definirDespacho } from '@shared/notificacao/despacho'
import { type InstanceRegistry, registerAll } from '@shared/types/Registry'
import { type DependencyContainer, container as rootContainer } from 'tsyringe-neo'
import { truncar } from './semear'

export type TestMode = 'mock' | 'integration' | 'real'

export interface TestBedOptions {
	registries: InstanceRegistry[]
	tables?: string[]
	testContainer?: DependencyContainer
}

export class TestBed {
	private constructor(
		readonly container: DependencyContainer,
		private readonly mode: TestMode,
		private readonly tables: string[],
	) {}

	static async create(mode: TestMode, options: TestBedOptions): Promise<TestBed> {
		const container = options.testContainer ?? rootContainer.createChildContainer()
		for (const registry of options.registries) {
			registerAll(container, registry[mode])
		}
		/**
		 * O `Handler` despacha pelo despacho definido, não pelo container (ver `despacho.ts`). Com
		 * o `SHARED_REGISTRY`, é o deste container, com o `EmailProvider` dele; sem, fica nulo e as
		 * notificações esperam `PENDENTE` — o teste que não olha e-mail não precisa montar um.
		 */
		definirDespacho(
			container.isRegistered(DespachoDeNotificacoes, true)
				? () => container.resolve(DespachoDeNotificacoes)
				: null,
		)
		return new TestBed(container, mode, options.tables ?? [])
	}

	// biome-ignore lint/suspicious/noExplicitAny: token pode ser classe abstrata
	resolve<T>(token: any): T {
		return this.container.resolve<T>(token)
	}

	async reset(): Promise<void> {
		if (this.mode === 'mock') return
		await truncar(this.tables)
	}

	async destroy(): Promise<void> {
		definirDespacho(null)
		this.container.clearInstances()
	}
}
