'use client'

import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'
import { NovoEmpreendimentoConectada } from '@/components/hub/gerente/conectadas/FormularioDeEmpreendimentoConectada'

export default function NovoEmpreendimentoPage() {
	return (
		<ExigePapel papeis={['GERENTE']} pagina="Novo empreendimento">
			{iniciais => <NovoEmpreendimentoConectada iniciais={iniciais} />}
		</ExigePapel>
	)
}
