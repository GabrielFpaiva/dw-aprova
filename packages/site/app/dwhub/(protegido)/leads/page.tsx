'use client'

import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { LeadsConectada } from '@/components/hub/admin/conectadas/LeadsConectada'

export default function LeadsPage() {
	return (
		<ExigePapel papeis={['ADMIN_GERAL']} pagina="Leads">
			{iniciais => <LeadsConectada iniciais={iniciais} />}
		</ExigePapel>
	)
}
