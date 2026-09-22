'use client'

import { useParams } from 'next/navigation'
import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { CadastrarSimulacaoConectada } from '@/components/hub/correspondente/conectadas/CadastrarSimulacaoConectada'

export default function CadastrarSimulacaoPage() {
	const { id } = useParams<{ id: string }>()
	return (
		<ExigePapel papeis={['CORRESPONDENTE']} pagina="Cadastrar simulação">
			{iniciais => <CadastrarSimulacaoConectada id={id} iniciais={iniciais} />}
		</ExigePapel>
	)
}
