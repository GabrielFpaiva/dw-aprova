'use client'

import { ExigePapel } from '@/components/hub/dono/conectadas/ExigePapel'
import { NovoClienteConectada } from '@/components/hub/dono/conectadas/NovoClienteConectada'

/** B14: criar novo cliente. O cliente nasce na carteira de quem cadastra — só o corretor cadastra. */
export default function NovoClientePage() {
	return (
		<ExigePapel papeis={['CORRETOR']} pagina="Novo cliente">
			{iniciais => <NovoClienteConectada iniciais={iniciais} />}
		</ExigePapel>
	)
}
