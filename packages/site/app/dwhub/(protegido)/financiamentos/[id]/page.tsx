'use client'

import { useParams } from 'next/navigation'
import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { ProcessoCorrespondenteConectada } from '@/components/hub/correspondente/conectadas/ProcessoConectada'

/** C02 · Processo Caixa. A versão do admin (A08) saiu: o Dono vê o processo dentro da negociação. */
export default function ProcessoPage() {
	const { id } = useParams<{ id: string }>()
	return (
		<ExigePapel papeis={['CORRESPONDENTE']} pagina="Financiamentos">
			{iniciais => <ProcessoCorrespondenteConectada id={id} iniciais={iniciais} />}
		</ExigePapel>
	)
}
