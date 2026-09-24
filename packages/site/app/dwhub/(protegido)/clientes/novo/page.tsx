'use client'

import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { NovoClienteConectada } from '@/components/hub/admin/conectadas/NovoClienteConectada'

/** B14: criar novo cliente. O cliente nasce na carteira de quem cadastra — só o corretor cadastra. */
export default function NovoClientePage() {
	return (
		<ExigePapel papeis={['CORRETOR']} pagina="Novo cliente">
			{iniciais => <NovoClienteConectada iniciais={iniciais} quem="CORRETOR" />}
		</ExigePapel>
	)
}
