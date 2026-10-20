import { SEGREDO_JWT_DO_PERCURSO } from './contas'

/**
 * O ambiente da API do percurso (`api-percurso.ts`), escrito sobre o que o processo herdou.
 *
 * Segredos e destinos externos são **impostos**, não padrões: o percurso pode subir pelo `nx` ou
 * pelo `bun` na raiz, que carregam o `.env` da raiz (o do projeto remoto). O Supabase de mentira
 * assina sessão para quem tiver a senha fixa; com o `AUTH_JWT_SECRET` herdado, esse JWT valeria no
 * remoto. Porta e origem, que não abrem nada, continuam escolhíveis.
 */
export function prepararAmbienteDoPercurso(
	env: Record<string, string | undefined>,
	portaSupabase: number,
): void {
	env.PORT ??= '3201'
	env.CORS_ORIGINS ??= 'http://localhost:3200'
	// só a origem: quem monta o link põe o `/dwhub` (task 102.1; com ele aqui, o convite ia a `/dwhub/dwhub/…`)
	env.HUB_URL ??= env.CORS_ORIGINS.split(',')[0]

	env.AUTH_JWT_SECRET = SEGREDO_JWT_DO_PERCURSO
	env.CLIENTE_TOKEN_SECRET = 'segredo-do-token-de-cliente-do-percurso-local'
	env.IDENTIFICACAO_PEPPER = 'pepper-da-identificacao-do-percurso-local'
	env.SUPABASE_URL = `http://localhost:${portaSupabase}`
	env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-do-supabase-local'
	env.SUPABASE_BUCKET_DOCUMENTOS = 'documentos'
	// O Resend exige as duas no construtor; o mock registrado por `api-percurso.ts` é que atende.
	env.RESEND_API_KEY = 'nao-usada'
	env.RESEND_FROM_EMAIL = 'percurso@localhost'
	delete env.AUTH_JWKS_URL
	delete env.SERASA_CLIENT_ID
	delete env.FCM_SERVICE_ACCOUNT
}
