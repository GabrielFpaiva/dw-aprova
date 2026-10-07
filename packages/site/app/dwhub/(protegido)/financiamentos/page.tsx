'use client'

import { Suspense } from 'react'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'
import { FinanciamentosConectada } from '@/components/hub/gerente/conectadas/FinanciamentosConectada'

/** A07. O correspondente vê os processos dele; o Gerente, os de todos, só leitura. */
export default function FinanciamentosPage() {
	return (
		// a aba e a busca moram na URL (`useSearchParams`)
		<Suspense fallback={null}>
			<ExigePapel papeis={['GERENTE', 'CORRESPONDENTE']} pagina="Financiamentos">
				{(iniciais, perfil) => (
					<FinanciamentosConectada iniciais={iniciais} doGerente={perfil.papel === 'GERENTE'} />
				)}
			</ExigePapel>
		</Suspense>
	)
}
