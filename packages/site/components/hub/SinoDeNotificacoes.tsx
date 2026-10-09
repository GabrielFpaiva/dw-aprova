'use client'

import { Bell } from 'lucide-react'
import Link from 'next/link'
import { useLeitura } from '@/lib/hub/api'
import {
	CAMINHO_DO_SINO,
	intervaloDoSino,
	type LeituraDaCentral,
	marcadorDoSino,
} from '@/lib/hub/notificacoes'
import type { Perfil } from '@/lib/hub/perfil'

/**
 * O sino da navbar (nó `D6DlQD` do b001Qn, task 23): leva à central (G02), e o marcador acende só com
 * não lidas. A #134 o tirou enquanto a central não existia: uma bolinha sempre acesa não dizia nada.
 */
export function Sino({ naoLidas, aoAbrir }: { naoLidas: number | undefined; aoAbrir?: () => void }) {
	const { aceso, rotulo } = marcadorDoSino(naoLidas)
	return (
		<Link
			className="dwhub-notificacoes"
			data-slot="notificacoes"
			href="/dwhub/notificacoes"
			aria-label={rotulo}
			onClick={aoAbrir}
		>
			<Bell size={19} aria-hidden="true" />
			{aceso ? <span className="dwhub-notificacoes-marcador" aria-hidden="true" /> : null}
		</Link>
	)
}

/**
 * O sino que lê a contagem: a leitura viva relê ao abrir a tela, ao voltar o foco e na volta do papel
 * (`intervaloDoSino`), e para com a aba escondida. Marcar como lida é escrita, e toda escrita relê as
 * leituras abertas: o marcador apaga sem esperar a volta. O sino não tem "Tentar de novo": se a primeira
 * leitura falhar, a volta segue tentando (`releSemDado`).
 */
export function SinoConectado({ papel, aoAbrir }: { papel: Perfil['papel']; aoAbrir?: () => void }) {
	const leitura = useLeitura<LeituraDaCentral>(CAMINHO_DO_SINO, {
		intervalo: intervaloDoSino(papel),
		releSemDado: true,
	})
	// a navbar está em toda tela: uma resposta fora do formato apaga o marcador, e não derruba a tela
	const naoLidas = leitura.estado === 'pronta' ? leitura.dados?.contagem?.naoLidas : undefined
	return <Sino naoLidas={naoLidas} aoAbrir={aoAbrir} />
}
