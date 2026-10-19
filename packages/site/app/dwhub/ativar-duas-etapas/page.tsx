'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import type { AuthErrors } from '@/lib/auth'
import { comDestino, destinoDaBusca } from '@/lib/auth/destino'
import { emailDaSessao, rumoDoHub, telaDoRumo } from '@/lib/auth/login'
import { sair } from '@/lib/auth/sair'
import { AtivacaoDuasEtapas } from '../components/AtivacaoDuasEtapas'
import { AuthLayout } from '../components/AuthLayout'

/**
 * Ativar a verificação em duas etapas, para quem já tem conta e ainda não tem fator (task 101-F).
 *
 * Com o 2FA exigido (`NEXT_PUBLIC_EXIGIR_2FA`), o login e o guard do Hub mandam para cá a sessão sem
 * fator, com o `?destino=`. Antes ela era encerrada com um texto pedindo o link do convite, que quem
 * entrou antes de o 2FA ser ligado não tem. O passo é o mesmo da 04b do convite (`AtivacaoDuasEtapas`);
 * o texto aqui não fala em convite.
 *
 * Fica fora do `(protegido)`, senão o guard mandaria a própria tela para cá de novo. Por isso confere a
 * sessão ela mesma, com o mesmo `rumoDoHub`: sem sessão vai ao login; já com fator, ao código ou ao
 * destino (não cria um segundo fator); com o 2FA desligado, direto ao destino.
 *
 * A sessão `aal1` sem fator fica no navegador: num computador compartilhado, quem abrisse o Hub depois
 * cairia aqui na conta alheia e cadastraria o próprio celular. Por isso a tela diz de quem é a conta e
 * oferece "Não é você? Sair", e o passo (que abre o enroll ao montar) só monta depois de lido o e-mail.
 */

const MENSAGENS: Record<AuthErrors, string> = {
	CREDENCIAIS_INVALIDAS: 'Não foi possível ativar agora. Tente novamente.',
	EMAIL_NAO_CONFIRMADO: 'Seu e-mail ainda não foi confirmado.',
	CODIGO_MFA_INVALIDO: 'Código incorreto. Confira os 6 dígitos no aplicativo autenticador e tente de novo.',
	CODIGO_MFA_EXPIRADO: 'O código expirou. Veja o código atual no aplicativo autenticador e tente de novo.',
	FATOR_MFA_NAO_ENCONTRADO: 'Não encontramos a verificação em duas etapas da sua conta. Recarregue a página.',
	MFA_NAO_CONFIGURADO: 'Não foi possível ativar agora. Tente novamente.',
	MUITAS_TENTATIVAS: 'Muitas tentativas seguidas. Aguarde um instante antes de tentar de novo.',
	LINK_RECUPERACAO_EXPIRADO: 'Sua sessão expirou. Recarregue a página para entrar de novo.',
	SENHA_FRACA: 'Não foi possível ativar agora. Tente novamente.',
	SENHA_IGUAL_A_ATUAL: 'Não foi possível ativar agora. Tente novamente.',
	SESSAO_AUSENTE: 'Sua sessão expirou. Recarregue a página para entrar de novo.',
	ERRO_DESCONHECIDO: 'Algo deu errado. Tente novamente.',
}

export default function AtivarDuasEtapasPage() {
	const router = useRouter()
	const [destino, setDestino] = useState('/dwhub')
	// O passo só aparece depois de conferida a sessão: abrir o enroll de quem já tem fator criaria outro.
	// E com o e-mail já lido, para a tela nunca abrir o enroll sem dizer de quem é a conta.
	const [ativacao, setAtivacao] = useState<{ email: string | null } | null>(null)

	useEffect(() => {
		let cancelado = false
		// lido depois da montagem, como no login: a query não existe no HTML do servidor
		const destinoDaUrl = destinoDaBusca(window.location.search)
		setDestino(destinoDaUrl)

		Promise.all([rumoDoHub(), emailDaSessao()]).then(([rumo, email]) => {
			if (cancelado) return
			if (rumo === 'ativar-duas-etapas') setAtivacao({ email })
			else router.replace(telaDoRumo(rumo, destinoDaUrl))
		})
		return () => {
			cancelado = true
		}
	}, [router])

	return (
		<AuthLayout
			tituloLateral="Um código a mais, a cada entrada."
			subtituloLateral="Com a verificação em duas etapas, só quem está com o seu celular entra na sua conta."
		>
			<div className="dwhub-convite-copy">
				<h1>Ative a verificação em duas etapas</h1>
				<p>O DW Hub passou a pedir um código do aplicativo autenticador para entrar. Ative uma vez e siga.</p>
			</div>

			{ativacao ? (
				<AtivacaoDuasEtapas
					mensagens={MENSAGENS}
					aoAtivar={() => router.replace(destino)}
					conta={{ email: ativacao.email, aoSair: () => sair(comDestino('/dwhub/login', destino)) }}
				/>
			) : (
				<p className="dwhub-convite-ajuda">Verificando a sua sessão…</p>
			)}
		</AuthLayout>
	)
}
