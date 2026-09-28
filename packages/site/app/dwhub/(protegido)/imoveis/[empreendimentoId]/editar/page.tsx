'use client'

import { useParams } from 'next/navigation'
import { ExigePapel } from '@/components/hub/dono/conectadas/ExigePapel'
import { EditarEmpreendimentoConectada } from '@/components/hub/dono/conectadas/FormularioDeEmpreendimentoConectada'

export default function EditarEmpreendimentoPage() {
	const { empreendimentoId } = useParams<{ empreendimentoId: string }>()
	return (
		<ExigePapel papeis={['DONO']} pagina="Editar empreendimento">
			{iniciais => <EditarEmpreendimentoConectada iniciais={iniciais} empreendimentoId={empreendimentoId} />}
		</ExigePapel>
	)
}
