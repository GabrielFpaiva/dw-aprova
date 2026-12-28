'use client'

import { Suspense } from 'react'
import { DudaConectada } from '@/components/hub/gerente/conectadas/DudaConectada'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'

/** A aba Duda dos leads da Gerente (task 130.5): o que a Duda fez no Direct e quem espera a equipe. */
export default function DudaPage() {
	return (
		// o mês mora na URL (`useSearchParams`)
		<Suspense fallback={null}>
			<ExigePapel papeis={['GERENTE']} pagina="Duda">
				{iniciais => <DudaConectada iniciais={iniciais} />}
			</ExigePapel>
		</Suspense>
	)
}
