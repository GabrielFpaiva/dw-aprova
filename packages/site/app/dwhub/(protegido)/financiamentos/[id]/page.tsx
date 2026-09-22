'use client'

import { useParams } from 'next/navigation'
import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { ProcessoConectada } from '@/components/hub/admin/conectadas/ProcessoConectada'
import { ProcessoCorrespondenteConectada } from '@/components/hub/correspondente/conectadas/ProcessoConectada'

/** O mesmo processo, duas telas: o administrador acompanha (A08), o correspondente trabalha (C02). */
export default function ProcessoPage() {
	const { id } = useParams<{ id: string }>()
	return (
		<ExigePapel papeis={['ADMIN_GERAL', 'CORRESPONDENTE']} pagina="Financiamentos">
			{(iniciais, perfil) =>
				perfil.papel === 'CORRESPONDENTE' ? (
					<ProcessoCorrespondenteConectada id={id} iniciais={iniciais} />
				) : (
					<ProcessoConectada id={id} iniciais={iniciais} />
				)
			}
		</ExigePapel>
	)
}
