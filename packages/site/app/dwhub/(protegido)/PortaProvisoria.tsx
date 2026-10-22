'use client'

import { LayoutDashboard, LogOut } from 'lucide-react'
import Image from 'next/image'
import { useEffect, useState } from 'react'
import { sair } from '../../../lib/auth'
import { lerPerfilSemCache, levarAoAvisoDaContaDesativada } from '../../../lib/hub/api'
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
 * Nome e papel vêm de `GET /equipe/me` (`MeuPerfil`), pela mesma leitura sem cache da tela 05
 * (`lerPerfilSemCache`, `lib/hub/api.ts`): `NEXT_PUBLIC_API_URL` + token da sessão Supabase no
 * header `Authorization: Bearer`.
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
			const lido = await lerPerfilSemCache<{ nome: string; papel: string }>()
			if (cancelado) return
			// a conta desativada vai ao aviso, pela mesma trava do Hub (task 106.9)
			if (lido.tipo === 'conta-desativada') levarAoAvisoDaContaDesativada()
			if (lido.tipo === 'perfil') {
				setNome(lido.perfil.nome)
				setPapel(lido.perfil.papel)
			}
			// O guard do route group já garante sessão válida antes de chegar aqui; uma falha
			// neste fetch (rede, API fora do ar) não é motivo para expulsar o usuário — a
			// sidebar só fica sem nome/papel até a próxima tentativa (recarregar a página).
			setCarregandoPerfil(false)
		}

		buscarPerfil()
		return () => {
			cancelado = true
		}
	}, [])

	function aoSair() {
		setSaindo(true)
		sair()
	}

	return (
		<div className="hub-shell">
			<aside className="hub-sidebar">
				<div className="hub-marca">
					<span className="hub-marca-icone">
						<Image src="/brand/selo.png" alt="" width={32} height={32} />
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

				<button type="button" className="hub-sair" onClick={aoSair} disabled={saindo}>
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
