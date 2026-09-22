'use client'

import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { NovoClienteConectada } from '@/components/hub/admin/conectadas/NovoClienteConectada'

/** A14 · criar novo cliente: só o administrador geral, como no pen. */
export default function NovoClientePage() {
	return (
		<ExigePapel papeis={['ADMIN_GERAL']} pagina="Novo cliente">
			{iniciais => <NovoClienteConectada iniciais={iniciais} />}
		</ExigePapel>
	)
}
