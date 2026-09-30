import type { PassoLinhaDoTempo } from '@/components/hub/LinhaDoTempo'
import { ErroDaApi } from './api'
import { mensagemDoErro } from './errosDaNegociacao'
import { diaMes } from './formatar'

/**
 * As "etapas personalizadas" da linha do tempo (task 67, decisão 9 da supertask de 29/09): anotações
 * que corretor e correspondente escrevem ao lado das etapas oficiais, sem mudar nenhuma.
 *
 * O tamanho é o da entidade `Anotacao` da API (`TEXTO_DA_ANOTACAO`), e um teste lê o arquivo dela:
 * a tela que aceitasse mais mandaria o que já se sabe que vai falhar.
 */
export const TEXTO_DA_ANOTACAO = { minimo: 2, maximo: 140 } as const

/** O que as leituras da B08, da A06 e da C02 trazem em `anotacoes` (`AnotacaoLidaSchema`, na API). */
export interface AnotacaoLida {
	id: string
	texto: string
	em: Date
	autor: string
	papel: string
}

/** Como a API grava: pontas aparadas e toda sequência de espaço ou quebra de linha vira um espaço. */
export const normalizarAnotacao = (texto: string): string => texto.replace(/\s+/g, ' ').trim()

/**
 * Quantos caracteres, em pontos de código, como a API conta (o zod e o `char_length` do banco). O
 * `length` conta unidades UTF-16: "👍" daria 2, a tela ligaria o botão e a API recusaria (review da #179).
 */
export const caracteresDaAnotacao = (texto: string): number => [...texto].length

/**
 * Confere o texto antes de chamar a API, contando depois de normalizar — o `maxLength` nativo
 * contaria os espaços das pontas, que a API apara, e cortaria o fim calado.
 */
export function conferirAnotacao(digitado: string): { texto: string } | { erro: string } {
	const texto = normalizarAnotacao(digitado)
	const tamanho = caracteresDaAnotacao(texto)
	if (tamanho < TEXTO_DA_ANOTACAO.minimo)
		return { erro: `Escreva a etapa (pelo menos ${TEXTO_DA_ANOTACAO.minimo} caracteres).` }
	if (tamanho > TEXTO_DA_ANOTACAO.maximo)
		return { erro: `Use até ${TEXTO_DA_ANOTACAO.maximo} caracteres (tem ${tamanho}).` }
	return { texto }
}

/** Os papéis que anotam, em minúsculas, no detalhe da linha ("30/09 · Marcos Silva · corretor"). */
const PAPEL_NA_LINHA: Record<string, string> = { CORRETOR: 'corretor', CORRESPONDENTE: 'correspondente' }

const paraALinha = (a: AnotacaoLida): PassoLinhaDoTempo => ({
	titulo: a.texto,
	detalhe: [diaMes(a.em), a.autor, PAPEL_NA_LINHA[a.papel]].filter(Boolean).join(' · '),
	estado: 'feito',
	anotacao: true,
	chave: `anotacao:${a.id}`,
})

/**
 * As etapas oficiais com as anotações intercaladas pela data. Cada anotação entra antes da primeira
 * etapa cuja data (ou a da próxima etapa datada, para a que não tem data) é posterior a ela: depois
 * da última etapa alcançada antes dela, e antes das que ainda não chegaram. Uma etapa pulada, sem
 * data, no meio de duas datadas, não puxa a anotação para trás.
 *
 * `anotacoes` pode faltar: a API de antes da task 67 não manda o campo, e o Vercel pode publicar a
 * tela antes de o Render publicar a API.
 */
export function comAnotacoes(
	passos: { passo: PassoLinhaDoTempo; em: Date | null }[],
	anotacoes: readonly AnotacaoLida[] | undefined,
): PassoLinhaDoTempo[] {
	const pendentes = [...(anotacoes ?? [])].sort((a, b) => a.em.getTime() - b.em.getTime())
	const linha: PassoLinhaDoTempo[] = []
	passos.forEach(({ passo }, i) => {
		const limite = passos.slice(i).find(p => p.em !== null)?.em ?? null
		while (pendentes[0] && (limite === null || pendentes[0].em < limite))
			linha.push(paraALinha(pendentes.shift() as AnotacaoLida))
		linha.push(passo)
	})
	return [...linha, ...pendentes.map(paraALinha)]
}

/**
 * O texto do erro do "Adicionar etapa". Os da negociação que ele pode receber vêm do mapa comum;
 * dois ganham texto próprio, porque o comum fala de motivo e de mudança de etapa.
 */
export function mensagemDoErroDaAnotacao(erro: unknown): string {
	if (erro instanceof ErroDaApi && erro.codigo === 'NEGOCIACAO_ENCERRADA')
		return 'A negociação foi encerrada e não recebe mais etapas. Atualize a página.'
	if (
		erro instanceof ErroDaApi &&
		(erro.codigo === 'ENTRADA_INVALIDA' || erro.codigo === 'ANOTACAO_INVALIDA')
	)
		return `Escreva a etapa com ${TEXTO_DA_ANOTACAO.minimo} a ${TEXTO_DA_ANOTACAO.maximo} caracteres.`
	return mensagemDoErro(erro)
}
