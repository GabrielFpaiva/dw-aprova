'use client'

import { Suspense } from 'react'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'
import { LeadsDoGerenteConectada } from '@/components/hub/gerente/conectadas/LeadsConectada'

/** A02 · a Lista de leads da Gerente, no endereço dela (task 130.1): `/dwhub/leads` passa a ser a esteira. */
export default function ListaDeLeadsPage() {
	return (
		// os filtros moram na URL (`useSearchParams`)
		<Suspense fallback={null}>
			<ExigePapel papeis={['GERENTE']} pagina="Leads">
				{iniciais => <LeadsDoGerenteConectada iniciais={iniciais} />}
			</ExigePapel>
		</Suspense>
	)
}
