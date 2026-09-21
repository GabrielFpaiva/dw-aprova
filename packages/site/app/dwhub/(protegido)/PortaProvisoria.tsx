'use client'

import { Building2, LayoutDashboard, LogOut } from 'lucide-react'
import { useEffect, useState } from 'react'
import { obterClienteAuth } from '../../../lib/auth'
import { papelLegivel } from '../../../lib/papeis'
import './hub.css'

/**
 * Raiz do Hub pós-login (task 13 —
 * docs/superpowers/specs/2026-09-18-telas-de-autenticacao-design.md). É para onde login,
 * duas-etapas e convite (etapas de senha e de 2FA) redirecionam com `router.push('/dwhub')`
 * em caso de sucesso — antes desta task, essa rota dava 404.
 *
 * Fica dentro do route group `(protegido)` (ver `layout.tsx` ao lado — task 12): o guard já
 * garante, antes de qualquer render aqui, que existe sessão com MFA completo (aal2). Esta
 * página não precisa repetir essa checagem.
 *
 * ## Sidebar
 *
 * Nome e papel vêm de `GET /equipe/me` (`MeuPerfil`), com o mesmo padrão de fetch da tela 05
 * (`app/dwhub/sem-permissao/page.tsx`): `NEXT_PUBLIC_API_URL` + token da sessão Supabase no
 * header `Authorization: Bearer`. Não existe cliente HTTP compartilhado para `packages/api`
 * em `packages/site` ainda, então o fetch é local a este componente, como na tela 05.
 *
 * `papelLegivel` vem de `lib/papeis.ts`, não de `app/dwhub/sem-permissao/mapaPapeis.ts` — a
 * task pediu para decidir entre duplicar localmente ou extrair para um lugar comum; extrair
 * exigiria editar `mapaPapeis.ts` (trocá-lo por um re-export) para não duplicar de verdade, e
 * `mapaPapeis.ts` mora dentro da pasta de uma das 5 telas de autenticação, fora do escopo
 * desta task. Por isso: lugar comum novo (`lib/papeis.ts`), com o conteúdo duplicado uma vez
 * — sem tocar em `sem-permissao/`.
 *
 * ## Corpo da página
 *
 * As outras 29 telas do Hub não existem nesta spec — o corpo é só um placeholder. O item de
 * navegação "Visão geral" é o único da sidebar porque é a única rota que existe hoje.
 */
/**
 * A porta de entrada para quem ainda não tem tela própria (corretor, correspondente, admin de
 * imóveis). O administrador geral vê a A01 — ver `page.tsx`.
 */
export function PortaProvisoria() {
	const [nome, setNome] = useState<string | null>(null)
	const [papel, setPapel] = useState<string | null>(null)
	const [carregandoPerfil, setCarregandoPerfil] = useState(true)
	const [saindo, setSaindo] = useState(false)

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

				const perfil = (await resposta.json()) as { nome: string; papel: string }
				if (!cancelado) {
					setNome(perfil.nome)
					setPapel(perfil.papel)
				}
			} catch {
				// O guard do route group já garante sessão válida antes de chegar aqui; uma falha
				// neste fetch (rede, API fora do ar) não é motivo para expulsar o usuário — a
				// sidebar só fica sem nome/papel até a próxima tentativa (recarregar a página).
			} finally {
				if (!cancelado) setCarregandoPerfil(false)
			}
		}

		buscarPerfil()
		return () => {
			cancelado = true
		}
	}, [])

	async function sair() {
		setSaindo(true)
		await obterClienteAuth().auth.signOut()
		window.location.href = '/dwhub/login'
	}

	return (
		<div className="hub-shell">
			<aside className="hub-sidebar">
				<div className="hub-marca">
					<span className="hub-marca-icone">
						<Building2 size={18} />
					</span>
					<span>DW HUB</span>
				</div>

				<div className="hub-perfil">
					{carregandoPerfil ? (
						<span className="hub-perfil-carregando">Carregando perfil…</span>
					) : (
						<>
							<span className="hub-perfil-nome">{nome ?? 'Sem nome'}</span>
							<span className="hub-perfil-papel">
								{papel ? papelLegivel(papel) : 'Papel não identificado'}
							</span>
						</>
					)}
				</div>

				<nav className="hub-nav">
					<span className="hub-nav-item-atual">
						<LayoutDashboard size={18} />
						Visão geral
					</span>
				</nav>

				<button type="button" className="hub-sair" onClick={sair} disabled={saindo}>
					<LogOut size={18} />
					{saindo ? 'Saindo…' : 'Sair'}
				</button>
			</aside>

			<main className="hub-conteudo">
				<h1>Bem-vindo(a) ao DW Hub</h1>
				<p>
					O painel de quem toca a venda do começo ao fim — leads, clientes, negociações, financiamento e
					estoque.
				</p>

				<div className="hub-placeholder">
					As telas do Hub ainda estão sendo construídas. Por enquanto, esta é só a porta de entrada depois do
					login.
				</div>
			</main>
		</div>
	)
}
