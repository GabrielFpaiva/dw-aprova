'use client'

import { ExigePapel } from '@/components/hub/dono/conectadas/ExigePapel'
import { NovoEmpreendimentoConectada } from '@/components/hub/dono/conectadas/FormularioDeEmpreendimentoConectada'

export default function NovoEmpreendimentoPage() {
	return (
		<ExigePapel papeis={['DONO']} pagina="Novo empreendimento">
			{iniciais => <NovoEmpreendimentoConectada iniciais={iniciais} />}
		</ExigePapel>
	)
}
