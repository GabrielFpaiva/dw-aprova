'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { EXIGIR_2FA, obterClienteAuth } from '../../../lib/auth'

/**
 * Guard de rota das páginas protegidas do Hub (task 12 —
 * docs/superpowers/specs/2026-09-18-telas-de-autenticacao-design.md).
 *
 * ## Por que route group + client component, e não `proxy.ts` (o antigo `middleware.ts`)
 *
 * Next 16 renomeou `middleware.ts` para `proxy.ts`, mas a natureza não mudou: roda no edge,
 * antes de qualquer render, sem acesso a `localStorage`/`sessionStorage` do browser. O
 * `obterClienteAuth()` deste projeto (`lib/auth/cliente.ts`) usa o `@supabase/supabase-js`
 * padrão, que guarda a sessão em `localStorage` — não em cookie. Um `proxy.ts` não teria como
 * ler essa sessão sem reescrever o cliente de auth inteiro para o padrão `@supabase/ssr`
 * (cookies), o que é escopo muito maior que "guard de rota" e não foi pedido. A própria doc
 * do Next (`node_modules/next/dist/docs/01-app/01-getting-started/16-proxy.md`) avisa que
 * Proxy "should not be used as a full session management or authorization solution" — só para
 * checagens otimistas.
 *
 * A alternativa que sobra, e a escolhida: um layout client component num route group
 * `(protegido)`, que roda `auth.getSession()` (e, se houver sessão, `auth.mfa.
 * getAuthenticatorAssuranceLevel()`) no mesmo client Supabase que login/MFA/recuperação já
 * usam — mesma fonte de verdade, sem chamada de rede extra além do que o SDK já faz
 * localmente. `(protegido)` é um route group (parênteses não entram na URL — ver
 * `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/route-groups.md`),
 * então ele não é um root layout (o root de verdade continua `app/layout.tsx`, com
 * `<html>/<body>`) e não conflita com `app/dwhub/layout.tsx` (que só carrega `heroui.css`).
 * Só as rotas que precisam de sessão entram nele — as 5 telas de autenticação (`login/`,
 * `duas-etapas/`, `recuperar-senha/`, `convite/[token]/`, `sem-permissao/`) ficam fora, como
 * a task pediu, e continuam públicas.
 *
 * ## Regras de redirecionamento
 *
 * - Sem sessão nenhuma → `/dwhub/login`.
 * - Sessão existe, mas `nextLevel !== 'aal2'`: **sem fator TOTP nenhum** — convite abandonado
 *   antes da tela 04b. `nextLevel` é o teto que a sessão alcança, não o nível atual: só chega
 *   a `aal2` quando existe fator verificado, então essa checagem tem que vir antes da de MFA
 *   pendente, não depois — encerra a sessão (`signOut`) e manda para `/dwhub/login`, que
 *   devolve `MFA_NAO_CONFIGURADO` (ver `lib/auth/login.ts`) da próxima vez que a pessoa
 *   tentar entrar, em vez de liberar o Hub sem o segundo fator obrigatório.
 * - MFA pendente (`currentLevel: 'aal1'`, `nextLevel: 'aal2'`) → `/dwhub/duas-etapas`.
 * - Sessão completa (`aal2`) → libera `children`.
 *
 * ## O que este guard NÃO faz: checagem de papel por rota
 *
 * A regra "sessão completa mas o papel não abre esta rota → `/dwhub/sem-permissao`" não está
 * implementada aqui de propósito: hoje só existe uma página protegida (`/dwhub`, task 13), que
 * qualquer papel interno pode abrir — não há, ainda, nenhuma rota do Hub com um papel mínimo
 * diferente para comparar. As outras 29 telas do Hub (que teriam essa exigência) não existem
 * nesta spec.
 *
 * O mecanismo genérico para quando essas telas existirem: qualquer página dentro deste route
 * group pode, ela mesma, buscar `GET /equipe/me` (`MeuPerfil`, mesmo padrão de
 * `app/dwhub/sem-permissao/page.tsx`), comparar `papel` com o que a rota exige e, se não
 * bater, redirecionar para `/dwhub/sem-permissao?pagina=<nome da área>&exigido=<papel>` — o
 * contrato de query string já documentado no topo de `sem-permissao/page.tsx`. Não é uma
 * checagem que este layout compartilhado possa fazer sozinho, porque "qual papel a rota
 * exige" é um dado por página, não por segmento.
 */

type EstadoGuard = 'verificando' | 'liberado'

export default function DwHubProtegidoLayout({ children }: { children: React.ReactNode }) {
	const router = useRouter()
	const [estado, setEstado] = useState<EstadoGuard>('verificando')

	useEffect(() => {
		let cancelado = false

		async function verificar() {
			const supabase = obterClienteAuth()
			const { data: sessaoData } = await supabase.auth.getSession()

			if (!sessaoData.session) {
				if (!cancelado) router.replace('/dwhub/login')
				return
			}

			if (!EXIGIR_2FA) {
				if (!cancelado) setEstado('liberado')
				return
			}

			const { data: aalData, error: erroAal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
			if (erroAal || !aalData) {
				if (!cancelado) router.replace('/dwhub/login')
				return
			}

			if (aalData.nextLevel !== 'aal2') {
				await supabase.auth.signOut()
				if (!cancelado) router.replace('/dwhub/login')
				return
			}

			const mfaPendente = aalData.currentLevel === 'aal1'
			if (mfaPendente) {
				if (!cancelado) router.replace('/dwhub/duas-etapas')
				return
			}

			if (!cancelado) setEstado('liberado')
		}

		verificar()
		return () => {
			cancelado = true
		}
	}, [router])

	// Evita um flash do conteúdo protegido antes da checagem terminar. Sem CSS próprio de
	// propósito — esta tela nunca fica visível por mais que um instante em condições normais.
	if (estado === 'verificando') return null

	return children
}
