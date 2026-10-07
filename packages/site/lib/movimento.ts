/**
 * Quando a landing anima, decidido antes da primeira pintura.
 *
 * Os primitivos de `components/motion` só escondem o estado inicial (a linha atrás da máscara, a
 * foto recortada) debaixo da classe `js-motion` no `<html>`. Sem ela a página é o estado final:
 * sem JavaScript, com movimento reduzido ou com `?motion=0`, tudo já está no lugar, e o servidor
 * manda a mesma marcação nos dois casos (nada pula na hidratação).
 *
 * A mesma regra do `useMovimento`: `?motion=1` força, `?motion=0` desliga, senão vale o
 * `prefers-reduced-motion` do sistema.
 */
export function querMovimento(busca: string, reduzido: boolean): { ligar: boolean; forcar: boolean } {
	const forcado = new URLSearchParams(busca).get('motion')
	if (forcado === '1') return { ligar: true, forcar: true }
	if (forcado === '0') return { ligar: false, forcar: false }
	return { ligar: !reduzido, forcar: false }
}

/**
 * O `virtualScroll` do Lenis: ele suaviza só o gesto que é mais vertical que de lado. Sem isto,
 * toda roda com um pouco de vertical era dele, e o gesto de lado do trackpad sobre uma faixa que
 * rola para o lado (os depoimentos) não a movia; com `false` o Lenis deixa a rolagem nativa.
 */
export function lenisSuavizaOGesto({ deltaX, deltaY }: { deltaX: number; deltaY: number }): boolean {
	return Math.abs(deltaY) > Math.abs(deltaX)
}

/** Depois disto sem hidratar, a página desiste do movimento e mostra o estado final. */
export const DESISTIR_DO_MOVIMENTO_MS = 4000

/**
 * O script em linha do layout da landing: roda enquanto o HTML é lido, antes de o corpo pintar,
 * e põe a `js-motion` (e a `forca-motion` com `?motion=1`). Repete `querMovimento` à mão, porque
 * precisa ser texto. Se o JavaScript da página nunca chegar, ele tira a classe sozinho, para
 * nada ficar escondido atrás da máscara.
 */
export const SCRIPT_DE_MOVIMENTO = `(function(){try{var d=document.documentElement,f=new URLSearchParams(location.search).get('motion');var l=f==='1'||(f!=='0'&&!matchMedia('(prefers-reduced-motion: reduce)').matches);if(f==='1')d.classList.add('forca-motion');if(!l)return;d.classList.add('js-motion');setTimeout(function(){if(!('motionPronto' in d.dataset)){d.dataset.motionDesistiu='';d.classList.remove('js-motion')}},${DESISTIR_DO_MOVIMENTO_MS})}catch(e){}})()`
