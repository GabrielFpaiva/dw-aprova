'use client'

import { AnimatePresence } from 'motion/react'
import { useState } from 'react'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import { mascararCpf, mascararTelefone } from '@/lib/hub/cadastroDeCliente'
import {
	avisoDoLeadCadastrado,
	type CampoDoLead,
	corpoDoLead,
	cpfRepetidoNoLead,
	mensagemDoCadastroDeLead,
	type ValoresDoLead,
	validarLead,
} from '@/lib/hub/cadastroDeLead'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { chavesDaFila } from '@/lib/hub/filaDoCorretor'
import { diaRelativo, esperaDesde, iniciais as iniciaisDe } from '@/lib/hub/formatar'
import { navegar } from '@/lib/hub/navegacao'
import { useAcao } from '@/lib/hub/useAcao'
import { useAvisar } from '../../AvisoDoHub'
import { EstadoDaTela } from '../../EstadoDaTela'
import type { TomSelo } from '../../Selo'
import { DialogoDeNovoLead } from '../DialogoDeNovoLead'
import { VisaoGeralCorretor } from '../VisaoGeral'
import { acaoNovoLead, NAVBAR_DO_CORRETOR } from './navbar'

type TipoDaFila =
	| 'LEAD_SEM_CONTATO'
	| 'INTERESSE_NOVO'
	| 'UNIDADE_ESCOLHIDA'
	| 'DOCUMENTO_DEVOLVIDO'
	| 'VISITA_AMANHA'
	| 'VISITA_A_CONFIRMAR'
	| 'CLIENTE_NOVO'

/** O que `GET /hub/corretor/visao-geral` devolve (VisaoGeralCorretorOutputSchema, na API). */
interface VisaoGeralLida {
	clientes: { total: number; novosNoMes: number }
	negociacoes: { ativas: number; aguardandoCaixa: number }
	precisaDeVoce: { total: number; vencendoHoje: number }
	fila: {
		tipo: TipoDaFila
		clienteId: string
		cliente: string
		detalhe: string
		desdeEm: Date
		href: string
	}[]
}

/** O selo de cada motivo, nos tons que o pen dá a eles na B01. */
const SELO: Record<TipoDaFila, { tom: TomSelo; rotulo: string }> = {
	LEAD_SEM_CONTATO: { tom: 'danger', rotulo: 'Contato pendente' },
	INTERESSE_NOVO: { tom: 'warn', rotulo: 'Interesse novo' },
	UNIDADE_ESCOLHIDA: { tom: 'green', rotulo: 'Pode avançar' },
	DOCUMENTO_DEVOLVIDO: { tom: 'danger', rotulo: 'Corrigir documento' },
	VISITA_AMANHA: { tom: 'info', rotulo: 'Visita agendada' },
	VISITA_A_CONFIRMAR: { tom: 'warn', rotulo: 'Confirmar visita' },
	CLIENTE_NOVO: { tom: 'info', rotulo: 'Cliente novo' },
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** "Bom dia" até meio-dia, "Boa tarde" até 18 h, "Boa noite" depois — no fuso de Fortaleza. */
function saudacao(nome: string, agora: Date): string {
	const hora = Number(
		new Intl.DateTimeFormat('pt-BR', {
			hour: 'numeric',
			hour12: false,
			timeZone: 'America/Fortaleza',
		}).format(agora),
	)
	const periodo = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite'
	return `${periodo}, ${nome.split(' ')[0]}`
}

const LEAD_VAZIO: ValoresDoLead = { nome: '', cpf: '', telefone: '', email: '' }

/**
 * O "Novo lead" da B01 (task 18): o diálogo, o `POST /leads/cadastro` e o que vem depois. No sucesso,
 * a visão geral relê (o lead novo entra na fila do dia) antes de o diálogo fechar, e o aviso verde diz
 * que ele está em Meus leads. O CPF repetido vira erro do campo; da carteira, com "Abrir o cliente".
 */
function useNovoLead(recarregar: () => Promise<unknown>) {
	const [aberto, setAberto] = useState(false)
	const [valores, setValores] = useState<ValoresDoLead>(LEAD_VAZIO)
	const [erros, setErros] = useState<Partial<Record<CampoDoLead, string>>>({})
	const [existenteId, setExistenteId] = useState<string>()
	/** "Abrir o cliente" a caminho: o diálogo trava até a outra tela chegar (revisar-pr, #134). */
	const [indo, setIndo] = useState(false)
	const acao = useAcao(mensagemDoCadastroDeLead)
	const avisar = useAvisar()

	const abrir = () => {
		setValores(LEAD_VAZIO)
		setErros({})
		setExistenteId(undefined)
		setIndo(false)
		acao.limparErro()
		setAberto(true)
	}

	const mudar = (campo: CampoDoLead, valor: string) => {
		const mascarado =
			campo === 'cpf' ? mascararCpf(valor) : campo === 'telefone' ? mascararTelefone(valor) : valor
		setValores(v => ({ ...v, [campo]: mascarado }))
		// corrigir um campo tira só o erro dele; o "Abrir o cliente" é do CPF que mudou
		setErros(({ [campo]: _corrigido, ...restantes }) => restantes)
		if (campo === 'cpf') setExistenteId(undefined)
	}

	const cadastrar = async () => {
		const invalidos = validarLead(valores)
		setErros(invalidos)
		setExistenteId(undefined)
		if (Object.keys(invalidos).length) return
		let repetido: ReturnType<typeof cpfRepetidoNoLead> = null
		const ok = await acao.executar('cadastrar-lead', async () => {
			try {
				await chamarApi('/leads/cadastro', { metodo: 'POST', corpo: corpoDoLead(valores) })
			} catch (e) {
				repetido = cpfRepetidoNoLead(e)
				if (repetido) return
				throw e
			}
			await recarregar()
		})
		if (!ok) return
		if (repetido) {
			const { mensagem, clienteId } = repetido
			setErros(atuais => ({ ...atuais, cpf: mensagem }))
			setExistenteId(clienteId)
			return
		}
		avisar(avisoDoLeadCadastrado(valores.nome))
		setAberto(false)
	}

	const dialogo = (
		<AnimatePresence>
			{aberto ? (
				<DialogoDeNovoLead
					valores={valores}
					erros={erros}
					enviando={acao.ocupada === 'cadastrar-lead'}
					erro={acao.erro}
					indo={indo}
					aoAbrirExistente={
						existenteId
							? () => {
									setIndo(true)
									navegar(`/dwhub/clientes/${existenteId}`)
								}
							: undefined
					}
					aoMudar={mudar}
					aoCancelar={() => setAberto(false)}
					aoCadastrar={cadastrar}
				/>
			) : null}
		</AnimatePresence>
	)
	return { abrir, dialogo }
}

/** B01 ligada à API. */
export function VisaoGeralCorretorConectada({ iniciais, nome }: { iniciais: string; nome: string }) {
	const leitura = useLeitura<VisaoGeralLida>('/hub/corretor/visao-geral')
	const novoLead = useNovoLead(leitura.recarregar)
	const navbar = {
		ativa: 'visao-geral' as const,
		iniciais,
		...NAVBAR_DO_CORRETOR,
		acao: acaoNovoLead(novoLead.abrir),
	}
	if (leitura.estado !== 'pronta')
		return (
			<>
				<EstadoDaTela
					forma={ESQUELETO_DA_TELA.B01}
					navbar={navbar}
					erro={leitura.estado === 'erro' ? leitura.erro : undefined}
				/>
				{novoLead.dialogo}
			</>
		)

	const { clientes, negociacoes, precisaDeVoce, fila } = leitura.dados
	const agora = new Date()
	const chaves = chavesDaFila(fila)
	return (
		<>
			<VisaoGeralCorretor
				iniciais={iniciais}
				aoNovoLead={novoLead.abrir}
				saudacao={saudacao(nome, agora)}
				clientes={{
					valor: clientes.total,
					detalhe: `${plural(clientes.novosNoMes, 'entrou', 'entraram')} este mês`,
				}}
				negociacoes={{
					valor: negociacoes.ativas,
					detalhe: `${negociacoes.aguardandoCaixa} em financiamento`,
				}}
				precisaDeVoce={{
					valor: precisaDeVoce.total,
					detalhe: `${precisaDeVoce.vencendoHoje} vencendo o prazo hoje`,
				}}
				fila={fila.map((item, i) => ({
					id: chaves[i] as string,
					iniciais: iniciaisDe(item.cliente),
					cliente: item.cliente,
					detalhe: item.detalhe,
					// A visita ainda vai acontecer: o pen escreve o dia, não o tempo de espera.
					quando:
						item.tipo === 'VISITA_AMANHA'
							? diaRelativo(item.desdeEm, agora)
							: esperaDesde(item.desdeEm, agora),
					selo: SELO[item.tipo],
					href: item.href,
				}))}
			/>
			{novoLead.dialogo}
		</>
	)
}
