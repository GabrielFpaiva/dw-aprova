'use client'

import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { NegociacoesConectada } from '@/components/hub/admin/conectadas/NegociacoesConectada'

export default function NegociacoesPage() {
	return (
		<ExigePapel papeis={['ADMIN_GERAL']} pagina="Negociações">
			{iniciais => <NegociacoesConectada iniciais={iniciais} />}
		</ExigePapel>
	)
}
