/** Endereço público da landing. Sobrescreva em preview/staging. */
export const URL_SITE = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://dwimoveisjp.com.br'

/**
 * Indexação é OPT-IN, não opt-out.
 *
 * Enquanto a página roda com empreendimentos inventados e depoimentos de
 * demonstração (lib/conteudo.ts e lib/home.ts, marcados DEMO/PROVISÓRIO; a lista do que falta
 * está em docs/pendencias-dw-landing.md), qualquer buscador que a encontre publica
 * dado falso em nome da DW. Ligar exige ato deliberado: NEXT_PUBLIC_INDEXAR=true.
 *
 * Isso também protege os previews por pull request, que a Vercel publica em URL pública.
 */
export const PODE_INDEXAR = process.env.NEXT_PUBLIC_INDEXAR === 'true'

/** Rotas públicas da landing. O /dwhub é do painel e nunca entra aqui. */
export const ROTAS_PUBLICAS = [
	'/',
	'/como-funciona',
	'/colaboradores',
	'/duvidas',
	'/termos',
	'/privacidade',
	'/excluir-conta',
] as const
