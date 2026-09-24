'use client'

import { Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { chamarApi, ErroDaApi, useLeitura } from '@/lib/hub/api'
import { dataHora } from '@/lib/hub/formatar'
import { EstadoDaTela } from '../../EstadoDaTela'
import { type CampoDoPrazo, RegrasOperacionais, type RegrasOperacionaisProps } from '../RegrasOperacionais'

/** O que `GET /regras-operacionais` devolve (RegrasOperacionaisSchema, na API). */
interface RegrasLidas {
	prazos: Record<CampoDoPrazo, number>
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
]

const comoTexto = (prazos: Record<CampoDoPrazo, number>) =>
	Object.fromEntries(CAMPOS.map(c => [c, String(prazos[c])])) as Record<CampoDoPrazo, string>

/** 1 a 365 dias, inteiro — o mesmo intervalo do `CHECK` da migration 0019. */
function errosDe(valores: Record<CampoDoPrazo, string>): Partial<Record<CampoDoPrazo, string>> {
	const erros: Partial<Record<CampoDoPrazo, string>> = {}
	for (const campo of CAMPOS) {
		const n = Number(valores[campo])
		if (!valores[campo] || !Number.isInteger(n) || n < 1 || n > 365) erros[campo] = 'Use de 1 a 365 dias.'
	}
	return erros
}

const alteradoPor = (lidas: RegrasLidas) =>
	lidas.atualizadaEm && lidas.atualizadaPor
		? `Alterado por ${lidas.atualizadaPor} em ${dataHora(lidas.atualizadaEm)}`
		: undefined

/** G05 ligada à API: lê, valida 1–365, salva e trata o Salvar atrasado (409). */
export function RegrasOperacionaisConectada({ iniciais }: { iniciais: string }) {
	const leitura = useLeitura<RegrasLidas>('/regras-operacionais')
	const [lidas, setLidas] = useState<RegrasLidas>()
	const [valores, setValores] = useState<Record<CampoDoPrazo, string>>()
	const [salvando, setSalvando] = useState(false)
	const [retorno, setRetorno] = useState<RegrasOperacionaisProps['retorno']>()

	// A leitura só semeia o formulário uma vez: depois, quem manda é o que a pessoa digita e o que o
	// Salvar devolve — uma releitura não pode apagar o que ainda não foi salvo.
	useEffect(() => {
		if (leitura.estado === 'pronta' && !lidas) {
			setLidas(leitura.dados)
			setValores(comoTexto(leitura.dados.prazos))
		}
	}, [leitura, lidas])

	if (!lidas || !valores) {
		return (
			<EstadoDaTela
				navbar={{
					ativa: 'visao-geral',
					iniciais,
					temNotificacao: true,
					acao: { rotulo: 'Nova ação', icone: Plus },
				}}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)
	}

	const erros = errosDe(valores)
	const mudou = CAMPOS.some(c => valores[c] !== String(lidas.prazos[c]))
	const podeSalvar = mudou && Object.keys(erros).length === 0

	const salvar = async () => {
		setSalvando(true)
		setRetorno(undefined)
		try {
			const salvas = await chamarApi<RegrasLidas>('/regras-operacionais', {
				metodo: 'PUT',
				corpo: {
					...Object.fromEntries(CAMPOS.map(c => [c, Number(valores[c])])),
					atualizadaEm: lidas.atualizadaEm,
				},
			})
			setLidas(salvas)
			setValores(comoTexto(salvas.prazos))
			setRetorno({ tom: 'green', texto: 'Regras salvas. Valem para o que acontecer daqui pra frente.' })
		} catch (e) {
			if (e instanceof ErroDaApi && e.codigo === 'REGRAS_ALTERADAS_POR_OUTRO') {
				// Recarrega o que o outro salvou, mas mantém o que esta pessoa digitou: ela decide.
				const atuais = await chamarApi<RegrasLidas>('/regras-operacionais').catch(() => null)
				if (atuais) setLidas(atuais)
				const quem = atuais?.atualizadaPor ?? 'Outro administrador'
				const quando = atuais?.atualizadaEm ? ` em ${dataHora(atuais.atualizadaEm)}` : ''
				setRetorno({ tom: 'danger', texto: `${quem} alterou as regras${quando}. Confira e salve de novo.` })
			} else {
				setRetorno({ tom: 'danger', texto: 'Não deu para salvar agora. Nada foi alterado — tente de novo.' })
			}
		} finally {
			setSalvando(false)
		}
	}

	return (
		<RegrasOperacionais
			iniciais={iniciais}
			valores={valores}
			erros={mudou ? erros : undefined}
			fixos={lidas.fixos}
			distribuicao={lidas.distribuicao}
			alteradoPor={alteradoPor(lidas)}
			podeSalvar={podeSalvar}
			salvando={salvando}
			retorno={retorno}
			aoMudar={(campo, valor) => {
				setRetorno(undefined)
				setValores(v => (v ? { ...v, [campo]: valor } : v))
			}}
			aoSalvar={salvar}
		/>
	)
}
