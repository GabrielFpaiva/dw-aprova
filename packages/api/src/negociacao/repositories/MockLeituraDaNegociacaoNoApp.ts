import { type DetalhesDaNegociacaoNoApp, LeituraDaNegociacaoNoApp } from './LeituraDaNegociacaoNoApp'

/** Sem `definir`, o corretor de teste sem WhatsApp: os testes que não falam do corretor não precisam montar nada. */
export class MockLeituraDaNegociacaoNoApp extends LeituraDaNegociacaoNoApp {
	private readonly definidos = new Map<string, DetalhesDaNegociacaoNoApp>()

	definir(negociacaoId: string, detalhes: DetalhesDaNegociacaoNoApp): void {
		this.definidos.set(negociacaoId, detalhes)
	}

	async detalhes(negociacaoId: string): Promise<DetalhesDaNegociacaoNoApp | null> {
		return (
			this.definidos.get(negociacaoId) ?? {
				atualizadaEm: new Date(0),
				corretorNome: 'Corretor de Teste',
				corretorWhatsapp: null,
			}
		)
	}
}
