'use client'

import { useState } from 'react'
import { chamarApi, ErroDaApi, useLeitura } from '@/lib/hub/api'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { mensagemDaFalhaAoSalvarRegras } from '@/lib/hub/falhaAoSalvarRegras'
import { dataHora, percentual, percentualDigitado } from '@/lib/hub/formatar'
import { EstadoDaTela } from '../../EstadoDaTela'
import { type CampoDoPrazo, RegrasOperacionais, type RegrasOperacionaisProps } from '../RegrasOperacionais'

/** O que `GET /regras-operacionais` devolve (RegrasOperacionaisSchema, na API). */
interface RegrasLidas {
	prazos: Record<Exclude<CampoDoPrazo, 'limiteDeArquivoMb'>, number>
	/** O tamanho máximo por arquivo, em MB, e o teto técnico dele (o Storage de produção). */
	limiteDeArquivoMb: number
	tetoDeArquivoMb: number
	/** O percentual da comissão ("5.50"; nulo sem percentual). A API de antes da task 70 não o manda. */
	comissaoPercentual?: string | null
	fixos: RegrasOperacionaisProps['fixos']
	distribuicao: RegrasOperacionaisProps['distribuicao']
	atualizadaEm: Date | null
	atualizadaPor: string | null
}

const CAMPOS: CampoDoPrazo[] = [
	'leadSemContatoDias',
	'processoParadoDias',
	'clienteSemContatoDias',
	'acessoAposFimDias',
	'limiteDeArquivoMb',
]

/** Tudo o que a tela edita, num registro só: os prazos e o limite de arquivo. */
const editaveis = (lidas: RegrasLidas): Record<CampoDoPrazo, number> => ({
	...lidas.prazos,
	limiteDeArquivoMb: lidas.limiteDeArquivoMb,
})

const comoTexto = (lidas: RegrasLidas) =>
	Object.fromEntries(CAMPOS.map(c => [c, String(editaveis(lidas)[c])])) as Record<CampoDoPrazo, string>

/**
 * Prazos de 1 a 365 dias e tamanho por arquivo de 1 MB ao teto, inteiros — os mesmos intervalos dos
 * `CHECK` de `regra_operacional`.
 */
function errosDe(
	valores: Record<CampoDoPrazo, string>,
	tetoMb: number,
): Partial<Record<CampoDoPrazo, string>> {
	const erros: Partial<Record<CampoDoPrazo, string>> = {}
	for (const campo of CAMPOS) {
		const n = Number(valores[campo])
		const maximo = campo === 'limiteDeArquivoMb' ? tetoMb : 365
		if (!valores[campo] || !Number.isInteger(n) || n < 1 || n > maximo)
			erros[campo] = campo === 'limiteDeArquivoMb' ? `Use de 1 a ${tetoMb} MB.` : 'Use de 1 a 365 dias.'
	}
	return erros
}

/** "5,5" para o "5.50" da API; vazio sem percentual. */
const textoDoPercentual = (lido: string | null | undefined) => (lido ? percentual(lido).replace('%', '') : '')

/** O que o campo diz: `null` vazio (sem percentual), o decimal da API, ou `undefined` se não vale. */
function percentualDoCampo(texto: string): string | null | undefined {
	if (texto.trim() === '') return null
	return percentualDigitado(texto) ?? undefined
}

const ERRO_DO_PERCENTUAL = 'Use de 0,01 a 100%, com até duas casas.'

const alteradoPor = (lidas: RegrasLidas) =>
	lidas.atualizadaEm && lidas.atualizadaPor
		? `Alterado por ${lidas.atualizadaPor} em ${dataHora(lidas.atualizadaEm)}`
		: undefined

/** G05 ligada à API: lê, valida os intervalos, salva e trata o Salvar atrasado (409). */
export function RegrasOperacionaisConectada({ iniciais }: { iniciais: string }) {
	const leitura = useLeitura<RegrasLidas>('/regras-operacionais')
	const [lidas, setLidas] = useState<RegrasLidas>()
	const [valores, setValores] = useState<Record<CampoDoPrazo, string>>()
	/** O percentual da comissão como a pessoa digita (task 70), à parte: é texto decimal, não inteiro. */
	const [comissao, setComissao] = useState('')
	const [conflitoDaComissao, setConflitoDaComissao] = useState<string>()
	const [salvando, setSalvando] = useState(false)
	const [retorno, setRetorno] = useState<RegrasOperacionaisProps['retorno']>()
	/** Depois de um 409: o que a pessoa tentou salvar, campo a campo, contra o que o outro gravou. */
	const [emConflito, setEmConflito] = useState<Partial<Record<CampoDoPrazo, string>>>({})
	/** A releitura depois do 409 falhou: salvar de novo usaria a versão velha. */
	const [precisaRecarregar, setPrecisaRecarregar] = useState(false)

	// A leitura só semeia o formulário uma vez: depois, quem manda é o que a pessoa digita e o que o
	// Salvar devolve — uma releitura não pode apagar o que ainda não foi salvo. Na renderização, e não
	// num efeito, que piscava um quadro de esqueleto com a leitura já no cache (anexo B, A8).
	if (leitura.estado === 'pronta' && !lidas) {
		setLidas(leitura.dados)
		setValores(comoTexto(leitura.dados))
		setComissao(textoDoPercentual(leitura.dados.comissaoPercentual))
	}

	if (!lidas || !valores) {
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.G05}
				navbar={{
					ativa: 'visao-geral',
					iniciais,
				}}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)
	}

	const erros = errosDe(valores, lidas.tetoDeArquivoMb)
	/** A API de antes da task 70 não tem o percentual: sem ele, o painel some e o Salvar não o manda. */
	const temComissao = lidas.comissaoPercentual !== undefined
	const comissaoNoCampo = percentualDoCampo(comissao)
	const mudouComissao = temComissao && comissaoNoCampo !== lidas.comissaoPercentual
	const erroDaComissao = mudouComissao && comissaoNoCampo === undefined ? ERRO_DO_PERCENTUAL : undefined
	const mudou = CAMPOS.some(c => valores[c] !== String(editaveis(lidas)[c])) || mudouComissao
	const podeSalvar = mudou && Object.keys(erros).length === 0 && !erroDaComissao && !precisaRecarregar

	const salvar = async () => {
		setSalvando(true)
		setRetorno(undefined)
		setEmConflito({})
		setConflitoDaComissao(undefined)
		try {
			const salvas = await chamarApi<RegrasLidas>('/regras-operacionais', {
				metodo: 'PUT',
				corpo: {
					...Object.fromEntries(CAMPOS.map(c => [c, Number(valores[c])])),
					...(temComissao ? { comissaoPercentual: comissaoNoCampo } : {}),
					atualizadaEm: lidas.atualizadaEm,
				},
			})
			setLidas(salvas)
			setValores(comoTexto(salvas))
			setComissao(textoDoPercentual(salvas.comissaoPercentual))
			setRetorno({ tom: 'green', texto: 'Regras salvas. Valem para o que acontecer daqui pra frente.' })
		} catch (e) {
			if (e instanceof ErroDaApi && e.codigo === 'REGRAS_ALTERADAS_POR_OUTRO') {
				// Recarrega o que o outro salvou, mas mantém o que esta pessoa digitou: ela decide.
				const atuais = await chamarApi<RegrasLidas>('/regras-operacionais').catch(() => null)
				if (!atuais) {
					setPrecisaRecarregar(true)
					setRetorno({
						tom: 'danger',
						texto:
							'Outra pessoa alterou as regras, e não deu para buscar a versão nova. Recarregue a página antes de salvar.',
					})
					return
				}
				// Marca só o que esta pessoa mudou: o valor que ela tentou salvar e o que ficou gravado.
				const mudados = CAMPOS.filter(c => valores[c] !== String(editaveis(lidas)[c]))
				setEmConflito(
					Object.fromEntries(
						mudados.map(c => [c, `Você tentou salvar ${valores[c]}; está salvo ${editaveis(atuais)[c]}.`]),
					) as Partial<Record<CampoDoPrazo, string>>,
				)
				if (mudouComissao) {
					const salvo = atuais.comissaoPercentual ? percentual(atuais.comissaoPercentual) : 'sem percentual'
					setConflitoDaComissao(`Você tentou salvar ${comissao || 'sem percentual'}; está salvo ${salvo}.`)
				}
				setLidas(atuais)
				const quem = atuais.atualizadaPor ?? 'Outro Gerente'
				const quando = atuais.atualizadaEm ? ` em ${dataHora(atuais.atualizadaEm)}` : ''
				setRetorno({ tom: 'danger', texto: `${quem} alterou as regras${quando}. Confira e salve de novo.` })
			} else {
				setRetorno({ tom: 'danger', texto: mensagemDaFalhaAoSalvarRegras(e) })
			}
		} finally {
			setSalvando(false)
		}
	}

	return (
		<RegrasOperacionais
			iniciais={iniciais}
			valores={valores}
			erros={{ ...(mudou ? erros : {}), ...emConflito }}
			fixos={lidas.fixos}
			distribuicao={lidas.distribuicao}
			alteradoPor={alteradoPor(lidas)}
			podeSalvar={podeSalvar}
			salvando={salvando}
			retorno={retorno}
			aoMudar={(campo, valor) => {
				setRetorno(undefined)
				setEmConflito(({ [campo]: _, ...resto }) => resto)
				setValores(v => (v ? { ...v, [campo]: valor } : v))
			}}
			aoSalvar={salvar}
			comissao={
				temComissao
					? {
							valor: comissao,
							erro: erroDaComissao ?? conflitoDaComissao,
							aoMudar: valor => {
								setRetorno(undefined)
								setConflitoDaComissao(undefined)
								setComissao(valor)
							},
						}
					: undefined
			}
		/>
	)
}
