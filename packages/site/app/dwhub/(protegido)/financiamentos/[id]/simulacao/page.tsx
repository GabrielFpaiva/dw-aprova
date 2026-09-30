'use client'

import { useParams } from 'next/navigation'
import { CadastrarSimulacaoConectada } from '@/components/hub/correspondente/conectadas/CadastrarSimulacaoConectada'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'

export default function CadastrarSimulacaoPage() {
	const { id } = useParams<{ id: string }>()
	return (
		<ExigePapel papeis={['CORRESPONDENTE']} pagina="Cadastrar simulação">
			{iniciais => <CadastrarSimulacaoConectada id={id} iniciais={iniciais} />}
		</ExigePapel>
	)
}
