'use client'

import { useParams } from 'next/navigation'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'
import { EditarEmpreendimentoConectada } from '@/components/hub/gerente/conectadas/FormularioDeEmpreendimentoConectada'

export default function EditarEmpreendimentoPage() {
	const { empreendimentoId } = useParams<{ empreendimentoId: string }>()
	return (
		<ExigePapel papeis={['GERENTE']} pagina="Editar empreendimento">
			{iniciais => <EditarEmpreendimentoConectada iniciais={iniciais} empreendimentoId={empreendimentoId} />}
		</ExigePapel>
	)
}
