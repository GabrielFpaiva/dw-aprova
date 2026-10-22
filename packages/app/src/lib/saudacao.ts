import { useEffect, useState } from 'react'
import { useMovimentoReduzido } from './movimento'

/**
 * A saudação do topo do Explorar (task 114): "Olá, Ana!" (ou só "Olá!", sem nome no cadastro) e uma frase da faixa do
 * dia, que troca a cada abertura e aparece digitada. As frases cabem no topo: até 22 caracteres, o tamanho da do
 * desenho (`m4I76`).
 */
export type FaixaDoDia = 'manha' | 'tarde' | 'noite'

/** A frase do pen: a das stories medidas na régua, sem nome e sem digitação. */
export const FRASE_DO_DESENHO = 'Qual será o seu lar?'

export const FRASES_DA_SAUDACAO: Record<FaixaDoDia, readonly string[]> = {
	manha: [
		'Bom dia! Tudo bem?',
		'Tudo bem com você?',
		'Dormiu bem?',
		'Já tomou seu café?',
		'Começando bem o dia?',
		'Pronto para hoje?',
		'Que bom te ver cedo!',
		'Hoje é um bom dia.',
		'Bora ver uns imóveis?',
		'Um novo dia começou!',
		'Vamos achar seu lar?',
		'Que a manhã renda!',
		'Café e casa nova?',
		'Cedo e animado?',
		'Que tal planejar?',
		'Seu lar te espera.',
		'Bom dia pra você!',
		'Começar bem é tudo.',
		'Um passo de cada vez.',
		'Manhã boa pra sonhar.',
	],
	tarde: [
		'Boa tarde! Tudo bem?',
		FRASE_DO_DESENHO,
		'Como vai a tarde?',
		'Tudo certo por aí?',
		'Já almoçou?',
		'Como está seu dia?',
		'Que bom que veio!',
		'Uma pausa pra sonhar?',
		'Vamos dar uma olhada?',
		'Hora de planejar?',
		'Seu cantinho espera.',
		'O lar certo existe.',
		'Que tal um café?',
		'Tudo tranquilo aí?',
		'Cada passo conta.',
		'Vamos com calma?',
		'Boa tarde pra você!',
		'Que bom te ver aqui!',
		'Tudo nos conformes?',
		'Bora ver o que tem?',
	],
	noite: [
		'Boa noite! Tudo bem?',
		'Como foi o seu dia?',
		'Hora de relaxar?',
		'Descansando um pouco?',
		'Sonhando acordado?',
		'O dia rendeu?',
		'Boa noite, tudo certo?',
		'Uma olhadinha?',
		'Seu lar te aguarda.',
		'Uma última olhada?',
		'Fim de dia, enfim!',
		'Hora de sonhar alto.',
		'Como você está?',
		'A noite é sua.',
		'Já jantou?',
		'Planejando o amanhã?',
		'Bom descanso!',
		'Tudo bem por aí?',
		'Com calma, sem pressa.',
		'Noite tranquila?',
	],
}

/** Manhã das 5 às 11, tarde das 12 às 17, noite das 18 às 4 (a madrugada é noite: a confirmar com o Gabriel). */
export function faixaDoDia(hora: number): FaixaDoDia {
	if (hora >= 5 && hora < 12) return 'manha'
	if (hora >= 12 && hora < 18) return 'tarde'
	return 'noite'
}

/** Sorteia uma frase da faixa; a que cairia na da abertura anterior passa para a seguinte. */
export function escolherFrase(
	faixa: FaixaDoDia,
	{ anterior, sortear = Math.random }: { anterior: string | null; sortear?: () => number },
): string {
	const frases = FRASES_DA_SAUDACAO[faixa]
	const indice = Math.min(Math.floor(sortear() * frases.length), frases.length - 1)
	const frase = frases[indice] as string
	return frase === anterior ? (frases[(indice + 1) % frases.length] as string) : frase
}

const comInicialMaiuscula = (parte: string) =>
	parte.charAt(0).toLocaleUpperCase('pt-BR') + parte.slice(1).toLocaleLowerCase('pt-BR')

/** O que cabe no título de 30 px ao lado do mascote; a API aceita nomes de até 120 caracteres. */
const NOME_MAIS_LONGO = 14

/** Só o primeiro nome, com a inicial maiúscula (o Hub pode gravar tudo em maiúsculas). Sem nome, nenhum. */
export function primeiroNome(nome: string | null): string | null {
	const primeiro = nome?.trim().split(/\s+/)[0]
	if (!primeiro) return null
	const formatado = primeiro.split('-').map(comInicialMaiuscula).join('-')
	return formatado.length > NOME_MAIS_LONGO ? `${formatado.slice(0, NOME_MAIS_LONGO - 1)}…` : formatado
}

const ESPERA_ANTES_DE_DIGITAR_MS = 400
const POR_LETRA_MS = 55
/** O cursor pisca um pouco depois da última letra (duas piscadas de 1,2 s) e some. */
const CURSOR_DEPOIS_MS = 2_400

/** O que está na tela `decorrido` ms depois de a frase começar: quantas letras e se o cursor aparece. */
export function quadroDaDigitacao(texto: string, decorrido: number): { letras: number; cursor: boolean } {
	const letras = Math.min(
		Math.max(Math.floor((decorrido - ESPERA_ANTES_DE_DIGITAR_MS) / POR_LETRA_MS), 0),
		texto.length,
	)
	const fim = ESPERA_ANTES_DE_DIGITAR_MS + POR_LETRA_MS * texto.length
	return { letras, cursor: decorrido < fim + CURSOR_DEPOIS_MS }
}

/**
 * A frase digitada: o relógio anda até o cursor sumir e para. Com o movimento reduzido, ou `digitar` falso (as stories
 * medidas), a frase já vem inteira e sem cursor.
 */
export function useDigitacao(texto: string, digitar: boolean): { letras: number; cursor: boolean } {
	const movimentoReduzido = useMovimentoReduzido()
	const ligada = digitar && !movimentoReduzido
	const [decorrido, setDecorrido] = useState(0)
	useEffect(() => {
		if (!ligada) return
		const inicio = performance.now()
		setDecorrido(0)
		const relogio = setInterval(() => {
			const agora = performance.now() - inicio
			setDecorrido(agora)
			if (!quadroDaDigitacao(texto, agora).cursor) clearInterval(relogio)
		}, POR_LETRA_MS)
		return () => clearInterval(relogio)
	}, [texto, ligada])
	return ligada ? quadroDaDigitacao(texto, decorrido) : { letras: texto.length, cursor: false }
}

/** A frase da última abertura, no aparelho: a próxima abertura não a repete. */
const CHAVE_DA_ULTIMA_FRASE = 'dw.saudacao'

type Guardado = Pick<Storage, 'getItem' | 'setItem'>

function guardadoDoAparelho(): Guardado | null {
	try {
		return typeof window === 'undefined' ? null : window.localStorage
	} catch {
		return null
	}
}

let fraseDaAbertura: string | null = null
let jaDigitada = false

/**
 * A frase desta abertura do app: sorteada uma vez, na faixa da hora em que o app abriu, sem repetir a da abertura
 * anterior. O armazenamento bloqueado (navegação privada) só tira o "não repetir".
 */
export function fraseDestaAbertura(
	agora = new Date(),
	guardado: Guardado | null = guardadoDoAparelho(),
): string {
	if (fraseDaAbertura) return fraseDaAbertura
	let anterior: string | null = null
	try {
		anterior = guardado?.getItem(CHAVE_DA_ULTIMA_FRASE) ?? null
	} catch {}
	const frase = escolherFrase(faixaDoDia(agora.getHours()), { anterior })
	try {
		guardado?.setItem(CHAVE_DA_ULTIMA_FRASE, frase)
	} catch {}
	fraseDaAbertura = frase
	return frase
}

/**
 * Digitada só na primeira vez que aparece nesta abertura: voltar à aba Explorar mostra a frase inteira. A marca vai no
 * efeito, depois da montagem, e não no estado inicial, que o `StrictMode` calcula duas vezes.
 */
export function useDigitarUmaVez(): boolean {
	const [digitar] = useState(() => !jaDigitada)
	useEffect(() => {
		jaDigitada = true
	}, [])
	return digitar
}

/** Para os testes: esquece a abertura, como se o app abrisse de novo. */
export function esquecerAbertura(): void {
	fraseDaAbertura = null
	jaDigitada = false
}
