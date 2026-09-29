'use client'

import { useLinkStatus } from 'next/link'

/**
 * Fio de carregamento no topo da tela enquanto a rota do link clicado carrega.
 *
 * Mora dentro de cada `Link` da barra porque é lá que o `useLinkStatus` sabe do clique. Fica
 * sempre montado e só troca de estado, para não empurrar o texto do link. Fixo no topo da
 * janela, não do link.
 *
 * Em produção as quatro rotas são estáticas e já vêm pré-carregadas: a espera costuma nem
 * existir e o fio nem aparece (o CSS só o mostra depois de um instante, para não piscar numa
 * troca instantânea). Ele existe para a rede lenta, onde o clique sem resposta parece
 * travado.
 */
export function IndicadorDeCarga() {
	const { pending } = useLinkStatus()
	return <span aria-hidden="true" className="carga-rota" data-carregando={pending || undefined} />
}
