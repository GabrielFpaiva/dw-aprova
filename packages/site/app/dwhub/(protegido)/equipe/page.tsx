'use client'

import { EquipeConectada } from '@/components/hub/dono/conectadas/EquipeConectada'
import { ExigePapel } from '@/components/hub/dono/conectadas/ExigePapel'

export default function EquipePage() {
	return (
		<ExigePapel papeis={['DONO']} pagina="Equipe">
			{iniciais => <EquipeConectada iniciais={iniciais} />}
		</ExigePapel>
	)
}
