'use client'

import { AuditoriaConectada } from '@/components/hub/dono/conectadas/AuditoriaConectada'
import { ExigePapel } from '@/components/hub/dono/conectadas/ExigePapel'

export default function AuditoriaPage() {
	return (
		<ExigePapel papeis={['DONO']} pagina="Auditoria">
			{iniciais => <AuditoriaConectada iniciais={iniciais} />}
		</ExigePapel>
	)
}
