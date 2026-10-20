import { type InteresseNoApp, LeituraDoInteresseNoApp } from './LeituraDoInteresseNoApp'

export class MockLeituraDoInteresseNoApp extends LeituraDoInteresseNoApp {
	private readonly definidos = new Map<string, InteresseNoApp>()

	definir(clienteId: string, interesse: InteresseNoApp): void {
		this.definidos.set(clienteId, interesse)
	}

	async ultimoAberto(clienteId: string): Promise<InteresseNoApp | null> {
		return this.definidos.get(clienteId) ?? null
	}
}
