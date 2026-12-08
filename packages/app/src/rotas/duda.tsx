import { useQuery } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import type { JSX } from 'react'
import { CHAVES, type Contexto } from '../contexto'
import { lerMinhaCompra } from '../lib/compra'
import { CONVERSA_VAZIA, type ConversaComADuda, esperandoADuda, perguntar, whatsappDaDuda } from '../lib/duda'
import { abrirDuda, voltarDaDuda } from '../lib/navegacao'
import { AvisoDaDuda, Duda } from '../telas/Duda'

/** O que abre a Duda, ou `undefined` com o chat desligado na API. A leitura que falha também esconde: nada depende dela. */
export function useAbrirDuda(): (() => void) | undefined {
	const router = useRouter()
	const { api } = router.options.context as Contexto
	const { data } = useQuery({
		queryKey: CHAVES.chatLigado,
		queryFn: () => api.situacaoDoChat(),
		retry: false,
		staleTime: 5 * 60_000,
	})
	return data?.ligado ? () => void abrirDuda(router) : undefined
}

/**
 * `/duda`: o chat (spec `2026-12-08-duda-no-site-e-no-app-design.md`). A conversa mora no cache das leituras, que o "Sair" limpa.
 * A leitura da compra só escolhe o WhatsApp: se ela falha, o botão é o da DW.
 */
export function RotaDaDuda(): JSX.Element {
	const router = useRouter()
	const { api, queryClient } = router.options.context as Contexto
	const { data: conversa = CONVERSA_VAZIA } = useQuery<ConversaComADuda>({
		queryKey: CHAVES.duda,
		queryFn: () => CONVERSA_VAZIA,
		initialData: CONVERSA_VAZIA,
		enabled: false,
		staleTime: Number.POSITIVE_INFINITY,
		gcTime: Number.POSITIVE_INFINITY,
	})
	const compra = useQuery({ queryKey: CHAVES.minhaCompra, queryFn: () => lerMinhaCompra(api) })

	const enviar = async (texto: string) => {
		const atual = queryClient.getQueryData<ConversaComADuda>(CHAVES.duda) ?? conversa
		// o segundo toque no mesmo instante, antes de a tela redesenhar
		if (esperandoADuda(atual)) return
		const pergunta: ConversaComADuda = { ...atual, falas: [...atual.falas, { de: 'pessoa', texto }] }
		queryClient.setQueryData(CHAVES.duda, pergunta)
		const guardada = () => queryClient.getQueryCache().find({ queryKey: CHAVES.duda })
		const desta = guardada()
		const respondida = await perguntar(api, pergunta)
		// quem saiu da conta enquanto a Duda pensava limpou o cache: a resposta não volta para a próxima pessoa
		if (desta && guardada() === desta) queryClient.setQueryData(CHAVES.duda, respondida)
	}

	const aoVoltar = () => void voltarDaDuda(router)
	if (!conversa.aceitou)
		return (
			<AvisoDaDuda
				aoVoltar={aoVoltar}
				aoAceitar={() => queryClient.setQueryData(CHAVES.duda, { ...conversa, aceitou: true })}
			/>
		)
	return (
		<Duda
			conversa={conversa}
			urlDoWhatsapp={whatsappDaDuda(compra.data)}
			aoEnviar={texto => void enviar(texto)}
			aoVoltar={aoVoltar}
		/>
	)
}
