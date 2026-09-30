'use client'

import { useParams } from 'next/navigation'
import { ProcessoCorrespondenteConectada } from '@/components/hub/correspondente/conectadas/ProcessoConectada'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'

/** C02 · Processo Caixa. A versão do admin (A08) saiu: o Gerente vê o processo dentro da negociação. */
export default function ProcessoPage() {
	const { id } = useParams<{ id: string }>()
	return (
		<ExigePapel papeis={['CORRESPONDENTE']} pagina="Financiamentos">
			{iniciais => <ProcessoCorrespondenteConectada id={id} iniciais={iniciais} />}
		</ExigePapel>
	)
}
