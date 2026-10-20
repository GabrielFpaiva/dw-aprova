'use client'

import { Suspense } from 'react'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'
import { NotificacoesConectada } from '@/components/hub/notificacoes/conectadas/NotificacoesConectada'

/** G02 · central de notificações (task 23): de todo papel interno, pelo sino da navbar. */
export default function NotificacoesPage() {
	return (
		// a aba e os filtros moram na URL (`useSearchParams`)
		<Suspense fallback={null}>
			<ExigePapel papeis={['CORRETOR', 'CORRESPONDENTE', 'GERENTE', 'FINANCEIRO']} pagina="Notificações">
				{iniciais => <NotificacoesConectada iniciais={iniciais} />}
			</ExigePapel>
		</Suspense>
	)
}
