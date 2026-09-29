'use client'

import { Suspense } from 'react'
import { EquipeConectada } from '@/components/hub/dono/conectadas/EquipeConectada'
import { ExigePapel } from '@/components/hub/dono/conectadas/ExigePapel'

export default function EquipePage() {
	return (
		// a aba e a busca moram na URL (`useSearchParams`)
		<Suspense fallback={null}>
			<ExigePapel papeis={['DONO']} pagina="Equipe">
				{iniciais => <EquipeConectada iniciais={iniciais} />}
			</ExigePapel>
		</Suspense>
	)
}
