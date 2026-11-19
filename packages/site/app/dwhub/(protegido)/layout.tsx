'use client'

import { AnimatePresence, MotionConfig } from 'motion/react'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { AvisoDoHub } from '@/components/hub/AvisoDoHub'
import { esperaDaSplash, SplashDoHub } from '@/components/hub/SplashDoHub'
import { QuadroDoHub } from '@/components/hub/TelaHub'
import { levaAoAvisoDaContaDesativada } from '@/lib/hub/api'
import { acaoDoModo, CHAVE_DO_MODO, limparModo, noModoCorretor } from '@/lib/hub/modo'
import { useNavegacaoDoHub } from '@/lib/hub/navegacao'
import { esperaDoPerfil, PerfilDoHubContext, useLeituraDoPerfil } from '@/lib/hub/perfil'
import { useRegistrarPushDoHub } from '@/lib/hub/pushNativo'
import { rumoDoHub, telaDoRumo } from '../../../lib/auth/login'
import '@/components/hub/catalogo.css'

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
 * Só as rotas que precisam de sessão entram nele — as telas de autenticação (`login/`,
 * `duas-etapas/`, `recuperar-senha/`, `convite/[token]/`, `sem-permissao/` e, desde a task 101-F,
 * `ativar-duas-etapas/`) ficam fora, como a task pediu, e continuam públicas.
 *
 * ## Regras de redirecionamento
 *
 * - Sem sessão nenhuma → `/dwhub/login`.
 * - 2FA desligado (`NEXT_PUBLIC_EXIGIR_2FA`) → libera `children` sem ler o nível.
 * - Sessão existe, mas `nextLevel !== 'aal2'`: **sem fator TOTP nenhum** (convite abandonado antes
 *   da 04b, ou conta de antes de o 2FA ser ligado). `nextLevel` é o teto que a sessão alcança, não o
 *   nível atual: só chega a `aal2` quando existe fator verificado, então essa checagem vem antes da de
 *   MFA pendente → `/dwhub/ativar-duas-etapas`, com a sessão `aal1` mantida para o enroll. Antes ela
 *   era encerrada e o login pedia o link do convite, que quem já tinha conta não tem (task 101-F).
 * - MFA pendente (`currentLevel: 'aal1'`, `nextLevel: 'aal2'`) → `/dwhub/duas-etapas`.
 * - Sessão completa (`aal2`) → libera `children`.
 *
 * A decisão é `rumoDoHub` (`lib/auth/login.ts`), testada lá; aqui só se navega.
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

/** Menos que isso e a splash pisca por um quadro quando a sessão já está em cache. */
const MINIMO_DA_SPLASH_MS = 450

export default function DwHubProtegidoLayout({ children }: { children: React.ReactNode }) {
	const router = useRouter()
	// Os controles do Hub trocam de tela por este router (`navegar`), sem recarregar a página.
	useNavegacaoDoHub()
	const [estado, setEstado] = useState<EstadoGuard>('verificando')
	// O perfil é lido uma vez aqui, depois da sessão: as telas pegam pelo contexto em vez de relerem.
	const perfil = useLeituraDoPerfil(estado === 'liberado' ? '/equipe/me' : null)
	const inicio = useRef(Date.now())
	const [splashCumprida, setSplashCumprida] = useState(false)
	// Lida uma vez só, uma falha passageira viraria "sem perfil" até o F5: a splash segura enquanto
	// tenta de novo, e depois disso cada navegação tenta outra vez.
	const [tentativas, setTentativas] = useState(0)
	// A conta desativada não é falha passageira: o `chamarApi` já leva ao aviso, e tentar de novo só
	// gravaria outro `acesso_negado` (task 106.9). A decisão é `esperaDoPerfil`, testada lá.
	const espera = esperaDoPerfil({
		erro: perfil.erro,
		indoAoAviso: levaAoAvisoDaContaDesativada(),
		tentativas,
	})
	const pronto = estado === 'liberado' && !perfil.carregando && espera === null
	const { recarregar } = perfil
	// no app iOS: pede a permissão e registra o aparelho para o push (fora do app não faz nada)
	useRegistrarPushDoHub(pronto)

	useEffect(() => {
		if (espera === null) return
		const nova = setTimeout(() => {
			setTentativas(t => t + 1)
			recarregar()
		}, espera)
		return () => clearTimeout(nova)
	}, [espera, recarregar])

	// O erro vale para a rota em que aconteceu. Numa rota nova ele é velho: a tela que entra vê
	// "carregando" (senão o `ExigePapel` redireciona antes de a releitura começar) e o layout relê.
	const rota = usePathname()
	const [rotaDoErro, setRotaDoErro] = useState<string | null>(null)
	// biome-ignore lint/correctness/useExhaustiveDependencies: grava a rota do momento em que o erro chega, não segue a rota depois
	useEffect(() => {
		setRotaDoErro(perfil.erro ? rota : null)
	}, [perfil.erro])
	const erroVelho = perfil.erro && rotaDoErro !== null && rotaDoErro !== rota
	useEffect(() => {
		if (erroVelho) recarregar()
	}, [erroVelho, recarregar])
	const valorDoPerfil = erroVelho ? { ...perfil, carregando: true, erro: false } : perfil

	// A chave do modo corretor que a API não confirma (API de antes, papel que mudou) sai, e a página relê sem o
	// cabeçalho (task 118, passo 3). Recarrega uma vez: sem a chave, a próxima carga dá "nada".
	useEffect(() => {
		if (acaoDoModo(noModoCorretor(), perfil.perfil) === 'nada') return
		limparModo()
		window.location.replace(window.location.href)
	}, [perfil.perfil])

	// Outra aba trocou de modo: esta recarrega, senão mandaria o cabeçalho do outro modo com a tela deste. O Voltar
	// que traz do bfcache uma página do outro modo também (o `replace` da troca só tira a entrada atual, e o evento
	// `storage` não chega a uma página no bfcache).
	useEffect(() => {
		const modoDaCarga = noModoCorretor()
		function aoMudar(evento: StorageEvent) {
			if (evento.key === CHAVE_DO_MODO || evento.key === null) window.location.reload()
		}
		function aoVoltar(evento: PageTransitionEvent) {
			if (evento.persisted && noModoCorretor() !== modoDaCarga) window.location.reload()
		}
		window.addEventListener('storage', aoMudar)
		window.addEventListener('pageshow', aoVoltar)
		return () => {
			window.removeEventListener('storage', aoMudar)
			window.removeEventListener('pageshow', aoVoltar)
		}
	}, [])

	useEffect(() => {
		if (!pronto) return
		const espera = setTimeout(
			() => setSplashCumprida(true),
			esperaDaSplash(inicio.current, Date.now(), MINIMO_DA_SPLASH_MS),
		)
		return () => clearTimeout(espera)
	}, [pronto])

	useEffect(() => {
		let cancelado = false

		async function verificar() {
			const rumo = await rumoDoHub()
			if (cancelado) return
			if (rumo === 'liberado') {
				setEstado('liberado')
				return
			}
			// a tela que a pessoa tentou abrir (o link do e-mail), para o login devolvê-la a ela (task 43)
			router.replace(telaDoRumo(rumo, `${window.location.pathname}${window.location.search}`))
		}

		verificar()
		return () => {
			cancelado = true
		}
	}, [router])

	// A splash cobre a checagem e a leitura do perfil, e sai em fade por cima das telas já montadas.
	// Como o layout não remonta ao navegar pelo Hub, ela só aparece na primeira carga.
	// Uma vez fora, a splash não volta: a releitura depois de uma navegação acontece com as telas no ar.
	const jaMostrou = useRef(false)
	if (pronto && splashCumprida) jaMostrou.current = true
	// A tela monta debaixo da splash assim que o perfil chega, e não depois do mínimo da splash: a
	// leitura dela corre junto com a espera, em vez de começar só quando a splash sai (anexo B, item
	// 57). Montada, não desmonta mais, mesmo se o perfil voltar a carregar antes de a splash sair.
	const jaMontou = useRef(false)
	if (pronto) jaMontou.current = true
	const montarTelas = jaMontou.current
	const mostrarTelas = jaMostrou.current
	return (
		<MotionConfig reducedMotion="user">
			<PerfilDoHubContext.Provider value={valorDoPerfil}>
				{/* O quadro (fundo, navbar, corpo) é um só para todas as telas: do esqueleto ao dado, só o corpo troca.
				    O aviso verde mora aqui em cima, e atravessa a troca de tela (a C03 aprova e volta à C02). */}
				<AvisoDoHub>
					{montarTelas ? <QuadroDoHub coberto={!mostrarTelas}>{children}</QuadroDoHub> : null}
				</AvisoDoHub>
				<AnimatePresence>{mostrarTelas ? null : <SplashDoHub key="splash" />}</AnimatePresence>
			</PerfilDoHubContext.Provider>
		</MotionConfig>
	)
}
