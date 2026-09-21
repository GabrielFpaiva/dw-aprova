'use client'

import { EquipeConectada } from '@/components/hub/admin/conectadas/EquipeConectada'
import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'

export default function EquipePage() {
	return (
		<ExigePapel papeis={['ADMIN_GERAL']} pagina="Equipe">
			{iniciais => <EquipeConectada iniciais={iniciais} />}
		</ExigePapel>
	)
}
