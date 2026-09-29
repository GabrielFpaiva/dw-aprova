'use client'

import { ArrowLeft, Mail, ShieldAlert } from 'lucide-react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useState } from 'react'
import { obterClienteAuth } from '../../../lib/auth'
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
 *   /dwhub/sem-permissao?pagina=Clientes&exigido=DONO
 *
 * - `pagina` (opcional): nome legível, em português, da área que o usuário tentou abrir —
 *   o mesmo texto que aparece num item de menu (“Clientes”, “Financiamento”, “Estoque”…).
 *   Ausente → o subtítulo cai para "esta área", sem citar nenhuma página específica.
 * - `exigido` (opcional): o papel exigido pela rota negada, como o enum `PapelInterno` do
 *   backend (`CORRETOR` | `CORRESPONDENTE` | `DONO`). Não é usado no
 *   texto hoje (o subtítulo fala do papel do usuário, não do papel exigido), mas fica no
 *   contrato porque o guard de rota já sabe esse valor no momento do redirect, e telas
 *   futuras (ex.: mensagem "peça ao Dono") podem querer.
 *
 * ## Como o perfil real é obtido
 *
 * `GET {NEXT_PUBLIC_API_URL}/equipe/me` (usecase `MeuPerfil`), com o token de sessão do
 * Supabase (`obterClienteAuth().auth.getSession()`) no header `Authorization: Bearer`. Não
 * existe ainda um cliente HTTP compartilhado para `packages/api` em `packages/site` — o
 * fetch é local a este componente, como a task pediu.
 *
 * Se a sessão não existir ou a chamada falhar (401, rede etc.), o fallback é redirecionar
 * para `/dwhub/login` — mais seguro do que mostrar um subtítulo genérico numa tela que já é,
 * ela mesma, sobre controle de acesso.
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
 * auditoria.
 */
function SemPermissaoConteudo() {
	const searchParams = useSearchParams()
	const pagina = searchParams.get('pagina')

	const [papel, setPapel] = useState<string | null>(null)
	const [carregando, setCarregando] = useState(true)
	const [falhou, setFalhou] = useState(false)

	useEffect(() => {
		let cancelado = false

		async function buscarPerfil() {
			try {
				const apiUrl = process.env.NEXT_PUBLIC_API_URL
				if (!apiUrl) throw new Error('NEXT_PUBLIC_API_URL não configurada')

				const { data } = await obterClienteAuth().auth.getSession()
				const token = data.session?.access_token
				if (!token) throw new Error('sessão ausente')

				const resposta = await fetch(`${apiUrl}/equipe/me`, {
					headers: { Authorization: `Bearer ${token}` },
				})
				if (!resposta.ok) throw new Error(`GET /equipe/me falhou (${resposta.status})`)

				const perfil = (await resposta.json()) as { papel: string }
				if (!cancelado) {
					setPapel(perfil.papel)
					setCarregando(false)
				}
			} catch {
				if (!cancelado) {
					setFalhou(true)
					setCarregando(false)
				}
			}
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

	const subtitulo = papel
		? `Seu perfil é ${papelLegivel(papel)}, que não abre ${pagina ? `dados de ${pagina}` : 'esta área'}.`
		: null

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
							Acessos negados a rotas protegidas do Hub são registrados e ficam visíveis ao Dono. {agora}
							{pagina ? ` · página ${pagina}` : ''}.
						</p>
					</div>
				</div>

				<div className="sp-botoes">
					<Link href="/dwhub" className="sp-botao">
						<ArrowLeft size={18} />
						Voltar para a visão geral
					</Link>
					{/*
					 * A spec não define um endpoint de "pedir acesso" — não existe rota para isso em
					 * packages/api hoje. Um `mailto:` é o fallback mais honesto: abre o cliente de
					 * e-mail do usuário com a administração já preenchida como destinatária, sem
					 * fingir que existe uma ação de backend por trás do botão.
					 */}
					<a
						href={`mailto:administracao@dwaprova.com.br?subject=${encodeURIComponent(
							'Pedido de acesso — DW Hub',
						)}&body=${encodeURIComponent(
							`Olá! Meu perfil é ${papel ? papelLegivel(papel) : '(perfil não identificado)'} e preciso de acesso a ${
								pagina ?? '(área não identificada)'
							}.`,
						)}`}
						className="sp-botao-secundario"
					>
						<Mail size={18} />
						Pedir acesso ao Dono
					</a>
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
