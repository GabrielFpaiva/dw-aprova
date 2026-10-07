/**
 * A textura do navy na abertura das capas (o hero da home e as internas): uma grade fina com um
 * ponto em cada cruzamento, que se desenha do centro para fora enquanto a foto abre, anda de leve
 * e some quando a foto cobre a tela. É só CSS (`styles/movimento.css`, "Textura"): gradientes de
 * fundo, uma máscara radial que cresce, e transform e opacidade.
 *
 * Enfeite: `aria-hidden`, e só aparece debaixo da `html.js-motion`. Com movimento reduzido, ou
 * chegando pela barra (a foto já entra aberta), ela não existe na tela.
 */
export function TexturaDeAbertura() {
	return <div className="mv-textura" aria-hidden="true" />
}
