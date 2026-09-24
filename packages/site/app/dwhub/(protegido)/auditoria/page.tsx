'use client'

import { AuditoriaConectada } from '@/components/hub/admin/conectadas/AuditoriaConectada'
import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'

export default function AuditoriaPage() {
	return (
		<ExigePapel papeis={['DONO']} pagina="Auditoria">
			{iniciais => <AuditoriaConectada iniciais={iniciais} />}
		</ExigePapel>
	)
}
