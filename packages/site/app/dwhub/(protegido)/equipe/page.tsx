'use client'

import { Suspense } from 'react'
import { EquipeConectada } from '@/components/hub/gerente/conectadas/EquipeConectada'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'

export default function EquipePage() {
	return (
		// a aba e a busca moram na URL (`useSearchParams`)
		<Suspense fallback={null}>
			<ExigePapel papeis={['GERENTE']} pagina="Equipe">
				{iniciais => <EquipeConectada iniciais={iniciais} />}
			</ExigePapel>
		</Suspense>
	)
}
