'use client'

import { useParams } from 'next/navigation'
import { ExigePapel } from '@/components/hub/dono/conectadas/ExigePapel'
import { FormularioDeUnidadeConectada } from '@/components/hub/dono/conectadas/FormularioDeUnidadeConectada'

export default function NovaUnidadePage() {
	const { empreendimentoId } = useParams<{ empreendimentoId: string }>()
	return (
		<ExigePapel papeis={['DONO']} pagina="Nova unidade">
			{iniciais => <FormularioDeUnidadeConectada iniciais={iniciais} empreendimentoId={empreendimentoId} />}
		</ExigePapel>
	)
}
