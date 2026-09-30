'use client'

import { Suspense } from 'react'
import { InteressesConectada } from '@/components/hub/corretor/conectadas/InteressesConectada'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'

/** A fila de interesses é do corretor: ninguém mais atende manifestação de interesse. */
export default function InteressesPage() {
	return (
		// o filtro de empreendimento mora na URL (`useSearchParams`)
		<Suspense fallback={null}>
			<ExigePapel papeis={['CORRETOR']} pagina="Interesses">
				{iniciais => <InteressesConectada iniciais={iniciais} />}
			</ExigePapel>
		</Suspense>
	)
}
