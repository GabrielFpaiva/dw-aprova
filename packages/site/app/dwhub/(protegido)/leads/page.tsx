'use client'

import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { LeadsDoCorretorConectada } from '@/components/hub/corretor/conectadas/LeadsConectada'

/** B02 · Meus leads. Não existe lead sem corretor: a fila do admin (A02) saiu com ele. */
export default function LeadsPage() {
	return (
		<ExigePapel papeis={['CORRETOR']} pagina="Leads">
			{(iniciais, perfil) => <LeadsDoCorretorConectada iniciais={iniciais} nome={perfil.nome} />}
		</ExigePapel>
	)
}
