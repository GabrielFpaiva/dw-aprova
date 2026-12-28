'use client'

import { Suspense } from 'react'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'
import { TrafegoConectada } from '@/components/hub/gerente/conectadas/TrafegoConectada'

/** A aba Tráfego (task 130.6): só a Gerente. */
export default function TrafegoPage() {
	return (
		// o mês e a campanha moram na URL (`useSearchParams`)
		<Suspense fallback={null}>
			<ExigePapel papeis={['GERENTE']} pagina="Tráfego">
				{iniciais => <TrafegoConectada iniciais={iniciais} />}
			</ExigePapel>
		</Suspense>
	)
}
