'use client'

import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { RegrasOperacionaisConectada } from '@/components/hub/admin/conectadas/RegrasOperacionaisConectada'

/** G05 · regras operacionais: só o administrador geral, como no pen. Sem entrada no menu, como a A12. */
export default function RegrasPage() {
	return (
		<ExigePapel papeis={['ADMIN_GERAL']} pagina="Regras operacionais">
			{iniciais => <RegrasOperacionaisConectada iniciais={iniciais} />}
		</ExigePapel>
	)
}
