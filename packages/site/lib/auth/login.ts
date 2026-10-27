import type { SupabaseClient } from '@supabase/supabase-js'
import { lerPerfilSemCache, type PerfilSemCache, sessaoDoNavegador } from '../hub/api'
import { limparModo } from '../hub/modo'
import { guardarPerfilDoLogin } from '../hub/perfil'
import { obterClienteAuth } from './cliente'
import { EXIGIR_2FA } from './config'
import { comDestino } from './destino'
import { type AuthErrors, traduzirErroAuth } from './erros'

/** Para onde vai quem tem sessão: o Hub, o código do 2FA ou a ativação do 2FA. */
export type RumoDaSessao = 'liberado' | 'duas-etapas' | 'ativar-duas-etapas'

/** O login tem um rumo a mais: a conta desativada vai ao aviso, antes do 2FA (D-15). */
export type RumoDoLogin = RumoDaSessao | 'conta-desativada'

/** O guard do Hub ainda tem um rumo a mais: sem sessão, o login. */
export type RumoDoHub = RumoDoLogin | 'login'

export type ResultadoEntrar = { sucesso: true; rumo: RumoDoLogin } | { sucesso: false; erro: AuthErrors }

type Dependencias = {
	cliente?: SupabaseClient
	exigir2fa?: boolean
	/** A leitura de `/equipe/me` logo depois da senha (D-15); só o teste troca. */
	lerPerfil?: () => Promise<PerfilSemCache<unknown>>
}

type NivelDaSessao = { currentLevel: string | null; nextLevel: string | null }

/**
 * O que a sessão precisa antes do Hub, pelo Authenticator Assurance Level. `nextLevel` é o teto que a
 * sessão alcança, não o nível atual: só chega a `aal2` quando existe fator TOTP verificado.
 */
export function rumoDaSessao(nivel: NivelDaSessao): RumoDaSessao {
	if (nivel.nextLevel !== 'aal2') return 'ativar-duas-etapas'
	return nivel.currentLevel === 'aal1' ? 'duas-etapas' : 'liberado'
}

/**
 * O prazo da leitura de `/equipe/me` logo depois da senha (D-15). Mais curto que o do aviso (15 s): com a API
 * fora do ar, quem entra segue o rumo de hoje em até 5 s, em vez de esperar no "Entrando…".
 */
export const PRAZO_DA_LEITURA_NO_LOGIN_MS = 5_000

/** As telas de entrada de cada rumo, em literal para o `rotasDoHub.test.ts` conferir que existem. */
const ENTRADA_DO_RUMO: Record<Exclude<RumoDoHub, 'liberado'>, string> = {
	login: '/dwhub/login',
	'duas-etapas': '/dwhub/duas-etapas',
	'ativar-duas-etapas': '/dwhub/ativar-duas-etapas',
	'conta-desativada': '/dwhub/conta-desativada',
}

/** A tela de cada rumo, levando o destino adiante. `liberado` é o próprio destino. */
export function telaDoRumo(rumo: RumoDoHub, destino: string): string {
	if (rumo === 'liberado') return destino
	return comDestino(ENTRADA_DO_RUMO[rumo], destino)
}

/**
 * Tela 01 — sign-in por e-mail/senha, client-side contra o Supabase Auth. `rumo` diz a tela seguinte.
 *
 * Sem fator nenhum, `currentLevel` e `nextLevel` ficam os dois em `aal1`. Antes, com o 2FA exigido, essa
 * sessão era encerrada (`signOut` + `MFA_NAO_CONFIGURADO`) e a pessoa era mandada ao link do convite: quem
 * já tinha conta antes de o 2FA ser ligado não tinha link nenhum e ficava de fora (task 101-F). Agora a
 * sessão `aal1` fica e o rumo é `/dwhub/ativar-duas-etapas`, que ativa o fator; o Hub continua fechado
 * para ela, porque o guard (`rumoDoHub`) manda à ativação de novo. O convite (04a) usa o mesmo login para
 * abrir a sessão do enroll da 04b, e ignora o rumo: o passo seguinte dele já é ativar o fator.
 *
 * Com o 2FA desligado (`NEXT_PUBLIC_EXIGIR_2FA`), o nível nem é lido: entra direto, como antes.
 *
 * Antes de tudo isso, a conta desativada (D-15, task 106.9): logo depois da senha o login lê `/equipe/me`
 * (a API responde `CONTA_DESATIVADA` em aal1 também), e com esse código vai direto ao aviso, sem cadastrar
 * nem pedir o segundo fator: obrigar a cadastrar um fator numa conta desativada é pior que mostrar o aviso a
 * quem só tem a senha. Qualquer outro resultado da leitura (falha, rede, perfil) segue o rumo de hoje. O perfil
 * lido com o rumo `liberado` fica no cache do Hub, e o layout não o lê de novo (`comPerfilGuardado`).
 * `cliente`, `exigir2fa` e `lerPerfil` são para o teste; a tela não os passa.
 */
export async function entrar(
	{ email, senha }: { email: string; senha: string },
	{ cliente, exigir2fa = EXIGIR_2FA, lerPerfil }: Dependencias = {},
): Promise<ResultadoEntrar> {
	// antes de tudo: com o modo corretor da sessão anterior, o perfil do login viria no papel do modo (task 118)
	limparModo()
	const supabase = cliente ?? obterClienteAuth()
	const { error } = await supabase.auth.signInWithPassword({ email, password: senha })

	if (error) return { sucesso: false, erro: traduzirErroAuth(error) }

	const lido = await lerPerfilDoLogin(supabase, lerPerfil)
	if (lido.tipo === 'conta-desativada') return comPerfilGuardado(null, 'conta-desativada')

	if (!exigir2fa) return comPerfilGuardado(lido, 'liberado')

	const { data, error: erroAal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
	if (erroAal || !data) return { sucesso: false, erro: traduzirErroAuth(erroAal) }

	return comPerfilGuardado(lido, rumoDaSessao(data))
}

/**
 * O perfil que o login leu vai ao cache do Hub só com o rumo `liberado`: o layout abre logo em seguida e leria o
 * mesmo `/equipe/me` (`guardarPerfilDoLogin`). Nos passos do 2FA o Hub lê depois do fator, com outro token.
 */
async function comPerfilGuardado(
	lido: PerfilSemCache<unknown> | null,
	rumo: RumoDoLogin,
): Promise<ResultadoEntrar> {
	await guardarPerfilDoLogin(rumo === 'liberado' && lido?.tipo === 'perfil' ? lido : null)
	return { sucesso: true, rumo }
}

/**
 * A leitura de `/equipe/me` do login (D-15), com a sessão do cliente dado e o prazo do login: a API fora do ar
 * não segura quem entra. Só o 403 `CONTA_DESATIVADA` leva ao aviso; qualquer outro resultado (falha, rede,
 * perfil) segue o rumo de hoje.
 */
async function lerPerfilDoLogin(
	supabase: SupabaseClient,
	lerPerfil: Dependencias['lerPerfil'],
): Promise<PerfilSemCache<unknown>> {
	const ler =
		lerPerfil ??
		(() =>
			lerPerfilSemCache({ sessao: () => sessaoDoNavegador(supabase), prazoMs: PRAZO_DA_LEITURA_NO_LOGIN_MS }))
	// `lerPerfilSemCache` não rejeita; o `catch` é para o leitor trocado não prender o login
	return ler().catch((): PerfilSemCache<unknown> => ({ tipo: 'falha', email: null }))
}

/** A conta desta sessão foi desativada? A mesma leitura do login, para o guard do Hub. */
async function contaDesativada(
	supabase: SupabaseClient,
	lerPerfil: Dependencias['lerPerfil'],
): Promise<boolean> {
	return (await lerPerfilDoLogin(supabase, lerPerfil)).tipo === 'conta-desativada'
}

/**
 * O guard de `(protegido)/layout.tsx`: para onde vai quem abre uma tela do Hub. Sem sessão (ou sem
 * conseguir ler o nível dela), o login; com o 2FA exigido, o mesmo `rumoDaSessao` do login.
 *
 * Antes de mandar a um passo do 2FA, a mesma leitura do `entrar()` (D-15 estendida, task 106.9): a sessão
 * aal1 que ficou no navegador de uma conta desativada iria cadastrar ou pedir o segundo fator; vai ao aviso.
 * A navegação liberada não paga a leitura (o layout lê o perfil logo depois, e o 403 leva ao aviso).
 */
export async function rumoDoHub({
	cliente,
	exigir2fa = EXIGIR_2FA,
	lerPerfil,
}: Dependencias = {}): Promise<RumoDoHub> {
	const supabase = cliente ?? obterClienteAuth()
	const { data: sessaoData } = await supabase.auth.getSession()
	if (!sessaoData.session) return 'login'

	if (!exigir2fa) return 'liberado'

	const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
	if (error || !data) return 'login'

	const rumo = rumoDaSessao(data)
	if (rumo !== 'liberado' && (await contaDesativada(supabase, lerPerfil))) return 'conta-desativada'
	return rumo
}

/**
 * O e-mail da sessão aberta no navegador, ou `null` sem sessão. A ativação do 2FA o mostra antes do QR
 * (task 101-F): a sessão `aal1` de uma conta sem fator fica no navegador, e num computador compartilhado
 * quem abrisse o Hub em seguida cairia na ativação da conta alheia e cadastraria o próprio celular.
 * Lido da sessão local (`getSession`), sem ida à rede.
 */
export async function emailDaSessao({ cliente }: Pick<Dependencias, 'cliente'> = {}): Promise<string | null> {
	const supabase = cliente ?? obterClienteAuth()
	const { data } = await supabase.auth.getSession()
	return data.session?.user?.email ?? null
}
