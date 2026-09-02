import { db } from '@shared/db/drizzle'
import { type InstanceRegistry, registerAll } from '@shared/types/Registry'
import { sql } from 'drizzle-orm'
import { type DependencyContainer, container as rootContainer } from 'tsyringe-neo'

export type TestMode = 'mock' | 'integration' | 'real'

export interface TestBedOptions {
	registries: InstanceRegistry[]
	tabelas?: string[]
	testContainer?: DependencyContainer
}

export class TestBed {
	private constructor(
		readonly container: DependencyContainer,
		private readonly mode: TestMode,
		private readonly tabelas: string[],
	) {}

	static async create(mode: TestMode, options: TestBedOptions): Promise<TestBed> {
		const container = options.testContainer ?? rootContainer.createChildContainer()
		for (const registry of options.registries) {
			registerAll(container, registry[mode])
		}
		return new TestBed(container, mode, options.tabelas ?? [])
	}

	// biome-ignore lint/suspicious/noExplicitAny: token pode ser classe abstrata
	resolve<T>(token: any): T {
		return this.container.resolve<T>(token)
	}

	async reset(): Promise<void> {
		if (this.mode === 'mock') return
		for (const tabela of this.tabelas) {
			await db.execute(sql.raw(`TRUNCATE TABLE "${tabela}" CASCADE`))
		}
	}

	async destroy(): Promise<void> {
		this.container.clearInstances()
	}
}
