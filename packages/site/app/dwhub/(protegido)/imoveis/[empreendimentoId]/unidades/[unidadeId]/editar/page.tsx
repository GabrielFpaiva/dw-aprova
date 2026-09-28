'use client'

import { useParams } from 'next/navigation'
import { ExigePapel } from '@/components/hub/dono/conectadas/ExigePapel'
import { FormularioDeUnidadeConectada } from '@/components/hub/dono/conectadas/FormularioDeUnidadeConectada'

export default function EditarUnidadePage() {
	const { empreendimentoId, unidadeId } = useParams<{ empreendimentoId: string; unidadeId: string }>()
	return (
		<ExigePapel papeis={['DONO']} pagina="Editar unidade">
			{iniciais => (
				<FormularioDeUnidadeConectada
					iniciais={iniciais}
					empreendimentoId={empreendimentoId}
					unidadeId={unidadeId}
				/>
			)}
		</ExigePapel>
	)
}
