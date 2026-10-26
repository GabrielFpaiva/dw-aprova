import { mock } from 'bun:test'
// O import estático carrega o módulo real antes do 1º mock: o `mock.module` o remenda em lugar, e
// `...real` guarda toda exportação (`notFound`, `redirect`, `useParams`…) para quem não foi sobrescrita.
import * as real from 'next/navigation'

export type OpcoesDaNavegacao = {
	pathname?: string
	router?: Record<string, unknown>
	searchParams?: () => URLSearchParams
}

/** O `next/navigation` inteiro, com `usePathname`, `useRouter` e `useSearchParams` trocados pelos do teste. */
export function moduloDaNavegacao({
	pathname = '/dwhub',
	router = {},
	searchParams = () => new URLSearchParams(),
}: OpcoesDaNavegacao = {}) {
	return {
		...real,
		usePathname: () => pathname,
		useRouter: () => router,
		useSearchParams: searchParams,
	}
}

/**
 * Registra o `next/navigation` nos testes do site. É o único lugar que chama `mock.module` desse módulo
 * (`navegacao.test.ts` recusa o resto): um mock parcial vaza para os outros arquivos do processo.
 */
export function mockarNavegacao(opcoes: OpcoesDaNavegacao = {}): void {
	mock.module('next/navigation', () => moduloDaNavegacao(opcoes))
}
