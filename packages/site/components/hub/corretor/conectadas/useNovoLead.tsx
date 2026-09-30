'use client'

import { AnimatePresence } from 'motion/react'
import { useState } from 'react'
import { chamarApi } from '@/lib/hub/api'
import { mascararCpf, mascararTelefone } from '@/lib/hub/cadastroDeCliente'
import {
	avisoDoLeadCadastrado,
	type CampoDeTextoDoLead,
	type CampoDoLead,
	type CreditoDoLead,
	corpoDoLead,
	cpfRepetidoNoLead,
	mensagemDoCadastroDeLead,
	type ValoresDoLead,
	validarLead,
} from '@/lib/hub/cadastroDeLead'
import { navegar } from '@/lib/hub/navegacao'
import { useAcao } from '@/lib/hub/useAcao'
import { useAvisar } from '../../AvisoDoHub'
import { DialogoDeNovoLead } from '../DialogoDeNovoLead'

const LEAD_VAZIO: ValoresDoLead = {
	nome: '',
	cpf: '',
	telefone: '',
	email: '',
	consentimento: false,
	origem: '',
	observacao: '',
}

/**
 * O "Novo lead" da B01 e da visão geral do Gerente (task 18): o diálogo, o `POST /leads/cadastro` e o que vem depois. No sucesso,
 * a visão geral relê (o lead novo entra na fila do dia) antes de o diálogo fechar, e o aviso verde diz
 * o que a análise de crédito deu (a API a faz logo depois de gravar, na mesma resposta). O CPF repetido vira erro do campo; da carteira, com "Abrir o cliente".
 */
export function useNovoLead(
	recarregar: () => Promise<unknown>,
	/** O Gerente cadastra para o corretor com menos clientes (decisão de 30/09): muda os textos. */
	doGerente = false,
) {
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

	const mudar = (campo: CampoDeTextoDoLead, valor: string) => {
		const mascarado =
			campo === 'cpf' ? mascararCpf(valor) : campo === 'telefone' ? mascararTelefone(valor) : valor
		setValores(v => ({ ...v, [campo]: mascarado }))
		// corrigir um campo tira só o erro dele; o "Abrir o cliente" é do CPF que mudou
		setErros(({ [campo]: _corrigido, ...restantes }) => restantes)
		if (campo === 'cpf') setExistenteId(undefined)
	}

	const consentir = (marcado: boolean) => {
		setValores(v => ({ ...v, consentimento: marcado }))
		if (marcado) setErros(({ consentimento: _confirmado, ...restantes }) => restantes)
	}

	const cadastrar = async () => {
		const invalidos = validarLead(valores)
		setErros(invalidos)
		setExistenteId(undefined)
		if (Object.keys(invalidos).length) return
		let repetido: ReturnType<typeof cpfRepetidoNoLead> = null
		let credito: CreditoDoLead = null
		const ok = await acao.executar('cadastrar-lead', async () => {
			try {
				;({ credito } = await chamarApi<{ credito: CreditoDoLead }>('/leads/cadastro', {
					metodo: 'POST',
					corpo: corpoDoLead(valores),
				}))
			} catch (e) {
				repetido = cpfRepetidoNoLead(e, doGerente)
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
		avisar(avisoDoLeadCadastrado(valores.nome, doGerente, credito))
		setAberto(false)
	}

	const dialogo = (
		<AnimatePresence>
			{aberto ? (
				<DialogoDeNovoLead
					doGerente={doGerente}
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
					aoConsentir={consentir}
					aoCancelar={() => setAberto(false)}
					aoCadastrar={cadastrar}
				/>
			) : null}
		</AnimatePresence>
	)
	return { abrir, dialogo }
}
