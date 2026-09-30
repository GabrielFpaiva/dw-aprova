'use client'

import { useParams } from 'next/navigation'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'
import { FormularioDeUnidadeConectada } from '@/components/hub/gerente/conectadas/FormularioDeUnidadeConectada'

export default function NovaUnidadePage() {
	const { empreendimentoId } = useParams<{ empreendimentoId: string }>()
	return (
		<ExigePapel papeis={['GERENTE']} pagina="Nova unidade">
			{iniciais => <FormularioDeUnidadeConectada iniciais={iniciais} empreendimentoId={empreendimentoId} />}
		</ExigePapel>
	)
}
