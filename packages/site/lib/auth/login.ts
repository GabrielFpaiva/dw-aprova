import { obterClienteAuth } from './cliente'
import { EXIGIR_2FA } from './config'
import { type AuthErrors, traduzirErroAuth } from './erros'

export type ResultadoEntrar = { sucesso: true; precisaMfa: boolean } | { sucesso: false; erro: AuthErrors }

/**
 * Tela 01 — sign-in por e-mail/senha, client-side contra o Supabase Auth.
 *
 * `precisaMfa` reflete o Authenticator Assurance Level da sessão recém-criada.
 * `nextLevel` é o teto que a sessão consegue alcançar, não o nível atual: só chega a `aal2`
 * quando existe fator TOTP verificado — sem fator nenhum, `nextLevel` fica em `aal1` junto
 * com `currentLevel`, porque não há para onde subir.
 *
 * **Correção sobre a leitura anterior deste comentário:** ela dizia que quem não tem fator
 * "já sai em aal2" — o inverso do que a Supabase faz, e o defeito real era este: convite
 * abandonado antes da tela 04b (sem fator algum) tinha `currentLevel === nextLevel ===
 * 'aal1'`, `precisaMfa` computava `false`, e a pessoa entrava no Hub sem nunca ter
 * completado o segundo fator obrigatório do produto. Por isso `nextLevel !== 'aal2'` agora
 * vira `MFA_NAO_CONFIGURADO` — a sessão criada pelo login é encerrada (`signOut`) em vez de
 * ficar meio-autenticada por aí, e a pessoa é orientada a retomar o convite.
 *
 * **Exceção deliberada: `permitirSemMfa`.** A tela 04a chama `entrar()` logo depois de criar
 * a conta, exatamente para abrir a sessão que a 04b usa para fazer o enroll do primeiro
 * fator — nesse instante `nextLevel !== 'aal2'` é o estado normal e esperado, não um convite
 * abandonado. Com `permitirSemMfa: true`, essa checagem não roda: quem chama assim já sabe
 * que vai completar o enroll na sequência, e o guard de rota (`(protegido)/layout.tsx`)
 * continua sendo quem barra a entrada no Hub caso a pessoa nunca volte para a 04b.
 */
export async function entrar(
	{ email, senha }: { email: string; senha: string },
	{ permitirSemMfa = false }: { permitirSemMfa?: boolean } = {},
): Promise<ResultadoEntrar> {
	const supabase = obterClienteAuth()
	const { error } = await supabase.auth.signInWithPassword({ email, password: senha })

	if (error) return { sucesso: false, erro: traduzirErroAuth(error) }

	if (!EXIGIR_2FA) return { sucesso: true, precisaMfa: false }

	const { data, error: erroAal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
	if (erroAal || !data) return { sucesso: false, erro: traduzirErroAuth(erroAal) }

	if (data.nextLevel !== 'aal2') {
		if (!permitirSemMfa) {
			await supabase.auth.signOut()
			return { sucesso: false, erro: 'MFA_NAO_CONFIGURADO' }
		}
		return { sucesso: true, precisaMfa: false }
	}

	const precisaMfa = data.currentLevel === 'aal1'
	return { sucesso: true, precisaMfa }
}
