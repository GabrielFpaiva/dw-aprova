import type { SupabaseClient } from '@supabase/supabase-js'
import { obterClienteAuth } from './cliente'
import { EXIGIR_2FA } from './config'
import { comDestino } from './destino'
import { type AuthErrors, traduzirErroAuth } from './erros'

/** Para onde vai quem tem sessão: o Hub, o código do 2FA ou a ativação do 2FA. */
export type RumoDaSessao = 'liberado' | 'duas-etapas' | 'ativar-duas-etapas'

/** O guard do Hub ainda tem um rumo a mais: sem sessão, o login. */
export type RumoDoHub = RumoDaSessao | 'login'

export type ResultadoEntrar = { sucesso: true; rumo: RumoDaSessao } | { sucesso: false; erro: AuthErrors }

type Dependencias = { cliente?: SupabaseClient; exigir2fa?: boolean }

type NivelDaSessao = { currentLevel: string | null; nextLevel: string | null }

/**
 * O que a sessão precisa antes do Hub, pelo Authenticator Assurance Level. `nextLevel` é o teto que a
 * sessão alcança, não o nível atual: só chega a `aal2` quando existe fator TOTP verificado.
 */
export function rumoDaSessao(nivel: NivelDaSessao): RumoDaSessao {
	if (nivel.nextLevel !== 'aal2') return 'ativar-duas-etapas'
	return nivel.currentLevel === 'aal1' ? 'duas-etapas' : 'liberado'
}

/** As telas de entrada de cada rumo, em literal para o `rotasDoHub.test.ts` conferir que existem. */
const ENTRADA_DO_RUMO: Record<Exclude<RumoDoHub, 'liberado'>, string> = {
	login: '/dwhub/login',
	'duas-etapas': '/dwhub/duas-etapas',
	'ativar-duas-etapas': '/dwhub/ativar-duas-etapas',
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
 * `cliente` e `exigir2fa` são para o teste; a tela não os passa.
 */
export async function entrar(
	{ email, senha }: { email: string; senha: string },
	{ cliente, exigir2fa = EXIGIR_2FA }: Dependencias = {},
): Promise<ResultadoEntrar> {
	const supabase = cliente ?? obterClienteAuth()
	const { error } = await supabase.auth.signInWithPassword({ email, password: senha })

	if (error) return { sucesso: false, erro: traduzirErroAuth(error) }

	if (!exigir2fa) return { sucesso: true, rumo: 'liberado' }

	const { data, error: erroAal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
	if (erroAal || !data) return { sucesso: false, erro: traduzirErroAuth(erroAal) }

	return { sucesso: true, rumo: rumoDaSessao(data) }
}

/**
 * O guard de `(protegido)/layout.tsx`: para onde vai quem abre uma tela do Hub. Sem sessão (ou sem
 * conseguir ler o nível dela), o login; com o 2FA exigido, o mesmo `rumoDaSessao` do login.
 */
export async function rumoDoHub({ cliente, exigir2fa = EXIGIR_2FA }: Dependencias = {}): Promise<RumoDoHub> {
	const supabase = cliente ?? obterClienteAuth()
	const { data: sessaoData } = await supabase.auth.getSession()
	if (!sessaoData.session) return 'login'

	if (!exigir2fa) return 'liberado'

	const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
	if (error || !data) return 'login'

	return rumoDaSessao(data)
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
