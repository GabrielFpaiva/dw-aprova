'use client'

import { Suspense } from 'react'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'
import { FinanciamentosConectada } from '@/components/hub/gerente/conectadas/FinanciamentosConectada'

/** A07 na visão do correspondente. O Gerente não tem a fila: o processo aparece dentro da negociação. */
export default function FinanciamentosPage() {
	return (
		// a aba e a busca moram na URL (`useSearchParams`)
		<Suspense fallback={null}>
			<ExigePapel papeis={['GERENTE', 'CORRESPONDENTE']} pagina="Financiamentos">
				{iniciais => <FinanciamentosConectada iniciais={iniciais} />}
			</ExigePapel>
		</Suspense>
	)
}
