'use client'

import { ArrowLeft, LayoutDashboard, ShieldAlert } from 'lucide-react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useState } from 'react'
import { destinoDaBusca } from '../../../lib/auth/destino'
import { lerPerfilSemCache, levarAoAvisoDaContaDesativada } from '../../../lib/hub/api'
import { voltarAoModoGerente } from '../../../lib/hub/modo'
import { AuthLayout } from '../components/AuthLayout'
import './sem-permissao.css'
import { papelLegivel } from './mapaPapeis'

/**
 * Tela 05 (Acesso sem permissão) — task 4/11 de
 * docs/superpowers/specs/2026-09-18-telas-de-autenticacao-visual.md, seção "05 · Acesso sem
 * permissão". Textos exatos: título, subtítulo dinâmico, cartão de aviso e os dois botões.
 *
 * ## Contrato de navegação (query string)
 *
 * Nenhuma outra tela ainda redireciona para cá com parâmetros — isso é trabalho da task 12
 * (guards de rota). O formato escolhido aqui, para quem for implementar esses guards:
 *
 *   /dwhub/sem-permissao?pagina=Clientes&exigido=GERENTE
 *
 * - `pagina` (opcional): nome legível, em português, da área que o usuário tentou abrir —
 *   o mesmo texto que aparece num item de menu (“Clientes”, “Financiamento”, “Estoque”…).
 *   Ausente → o subtítulo cai para "esta área", sem citar nenhuma página específica.
 * - `exigido` (opcional): o papel exigido pela rota negada, como o enum `PapelInterno` do
 *   backend (`CORRETOR` | `CORRESPONDENTE` | `GERENTE`). Não é usado no
 *   texto hoje (o subtítulo fala do papel do usuário, não do papel exigido), mas fica no
 *   contrato porque o guard de rota já sabe esse valor no momento do redirect, e telas
 *   futuras (ex.: mensagem "peça ao Gerente") podem querer.
 *
 * ## Como o perfil real é obtido
 *
 * `GET {NEXT_PUBLIC_API_URL}/equipe/me` (usecase `MeuPerfil`), com o token de sessão do
 * Supabase no header `Authorization: Bearer`, pela leitura sem cache `lerPerfilSemCache`
 * (`lib/hub/api.ts`), fora do `chamarApi`.
 *
 * Se a sessão não existir ou a chamada falhar (401, rede etc.), o fallback é redirecionar
 * para `/dwhub/login` — mais seguro do que mostrar um subtítulo genérico numa tela que já é,
 * ela mesma, sobre controle de acesso. O 403 `CONTA_DESATIVADA` vai ao aviso da conta
 * desativada (task 106.9).
 *
 * ## Auditoria
 *
 * O backend grava toda recusa 403 em `acesso_negado`
 * (`packages/api/src/shared/http/Router.ts`) — mas essa recusa acontece do lado do backend,
 * numa chamada que esta tela não fez e não vê. Chegar aqui prova só que a navegação decidiu
 * mandar para `/dwhub/sem-permissao`, nunca que uma requisição 403 de verdade aconteceu
 * (a tela pode ser aberta direto pela URL, por exemplo). Sem endpoint de leitura dessa
 * tabela, não há como confirmar daqui — por isso o aviso fala da política em geral
 * ("tentativas ficam registradas"), nunca afirma que ESTA tentativa específica foi
 * registrada. `agora`/`pagina` são só o contexto da própria URL, não uma consulta à
 * auditoria. E não diz que o Gerente vê as tentativas: nenhuma tela lê `acesso_negado` hoje.
 *
 * ## Sem "Pedir acesso ao Gerente"
 *
 * O botão era um `mailto:` para um endereço que ninguém confirmou existir (anexo B, item 51), e a
 * API não tem pedido de acesso. O aviso diz para falar com o Gerente, sem prometer um canal.
 */
function SemPermissaoConteudo() {
	const searchParams = useSearchParams()
	const pagina = searchParams.get('pagina')

	const [papel, setPapel] = useState<string | null>(null)
	// a gerente no modo corretor (task 118, passo 3): a recusa é do modo, e ela mesma pode sair dele
	const [noModo, setNoModo] = useState(false)
	const [carregando, setCarregando] = useState(true)
	const [falhou, setFalhou] = useState(false)

	useEffect(() => {
		let cancelado = false

		async function buscarPerfil() {
			const lido = await lerPerfilSemCache<{ papel: string; noModoCorretor?: boolean }>()
			if (cancelado) return
			// a conta desativada não é papel sem permissão: vai ao aviso dela (task 106.9)
			if (lido.tipo === 'conta-desativada') {
				levarAoAvisoDaContaDesativada()
				return
			}
			if (lido.tipo === 'perfil') {
				setPapel(lido.perfil.papel)
				setNoModo(lido.perfil.noModoCorretor === true)
			} else setFalhou(true)
			setCarregando(false)
		}

		buscarPerfil()
		return () => {
			cancelado = true
		}
	}, [])

	// De propósito `window.location`, e não o router: a sessão caiu, e o login tem que começar com a
	// página recarregada, como no "Sair" (`lib/auth/sair.ts`). Pelo router, o cache das leituras ia
	// junto, e quem entrasse depois na mesma aba via o perfil e as telas de quem saiu (revisão da N1).
	// `replace`: voltar do login não deve trazer de novo a tela que acabou de falhar.
	useEffect(() => {
		if (falhou) window.location.replace('/dwhub/login')
	}, [falhou])

	const agora = new Date().toLocaleString('pt-BR', {
		day: 'numeric',
		month: 'long',
		hour: '2-digit',
		minute: '2-digit',
	})

	const area = pagina ? `dados de ${pagina}` : 'esta área'
	const subtitulo = !papel
		? null
		: noModo
			? `No modo corretor, você não abre ${area}.`
			: `Seu perfil é ${papelLegivel(papel)}, que não abre ${area}.`

	return (
		<AuthLayout
			tituloLateral="Cada perfil enxerga só o que precisa."
			subtituloLateral="Quem cuida do estoque não vê CPF, documento nem financiamento."
		>
			<div className="sp-copy">
				<h1>Esta área não faz parte do seu acesso</h1>
				{carregando || falhou ? <p className="sp-carregando">Carregando seu perfil…</p> : <p>{subtitulo}</p>}
			</div>

			<div className="sp-form">
				<div className="sp-aviso">
					<span className="sp-aviso-icone">
						<ShieldAlert size={18} />
					</span>
					<div className="sp-aviso-texto">
						<strong>Tentativas de acesso ficam registradas</strong>
						<p>
							Os acessos que o Hub recusa ficam registrados com o seu usuário.
							{noModo
								? ' Esta área é do modo gerente.'
								: ' Se o seu trabalho pede esta área, fale com o Gerente.'}{' '}
							{agora}
							{pagina ? ` · página ${pagina}` : ''}.
						</p>
					</div>
				</div>

				<div className="sp-botoes">
					{noModo ? (
						<button
							type="button"
							className="sp-botao"
							onClick={() => voltarAoModoGerente(destinoDaBusca(window.location.search))}
						>
							<LayoutDashboard size={18} />
							Voltar ao modo gerente
						</button>
					) : null}
					<Link href="/dwhub" className="sp-botao">
						<ArrowLeft size={18} />
						Voltar para a visão geral
					</Link>
				</div>
			</div>
		</AuthLayout>
	)
}

export default function SemPermissaoPage() {
	return (
		<Suspense fallback={null}>
			<SemPermissaoConteudo />
		</Suspense>
	)
}
