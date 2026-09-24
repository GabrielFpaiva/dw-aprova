'use client'

import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { RegrasOperacionaisConectada } from '@/components/hub/admin/conectadas/RegrasOperacionaisConectada'
import { QUEM_CONFIGURA_AS_REGRAS } from '@/lib/hub/papeis'

/** G05 · regras operacionais: só quem configura, como no pen. Sem entrada no menu, como a A12. */
export default function RegrasPage() {
	return (
		<ExigePapel papeis={QUEM_CONFIGURA_AS_REGRAS} pagina="Regras operacionais">
			{iniciais => <RegrasOperacionaisConectada iniciais={iniciais} />}
		</ExigePapel>
	)
}
