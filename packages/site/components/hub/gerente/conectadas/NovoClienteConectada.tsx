'use client'

import { UserPlus } from 'lucide-react'
import { useRef, useState } from 'react'
import { chamarApi, ErroDaApi } from '@/lib/hub/api'
import {
	CPF_DE_OUTRA_CARTEIRA,
	corpoDoCadastro,
	cpfRepetido,
	mascararCpf,
	mascararTelefone,
	type ValoresDoCadastro,
	validarCadastro,
} from '@/lib/hub/cadastroDeCliente'
import { data } from '@/lib/hub/formatar'
import { navegar } from '@/lib/hub/navegacao'
import { pendente } from '@/lib/hub/pendencias'
import { ETAPA_CLIENTE, type EtapaCliente } from '../../etapas'
import {
	type CampoDoCliente,
	type ClienteExistente,
	type CreditoDoCadastro,
	type EstadoDoCadastro,
	NovoCliente,
} from '../NovoCliente'

/** O que `GET /hub/admin/clientes/:id` devolve, no que o cartão da A14.1 usa. */
interface DetalheLido {
	cliente: { id: string; nome: string; desdeEm: Date; etapa: EtapaCliente }
	contagem: { interesses: number }
	responsaveis: { papel: 'CORRETOR' | 'CORRESPONDENTE'; nome: string }[]
}

/** O que `POST /clientes` devolve (CadastrarClienteOutputSchema, na API). */
interface CadastroFeito {
	clienteId: string
	resultado: CreditoDoCadastro
	leadId: string | null
}

const VAZIO: ValoresDoCadastro = {
	nome: '',
	cpf: '',
	telefone: '',
	email: '',
	consentimento: false,
}

/** Etapas em que o cliente tem uma negociação viva — só pode haver uma por cliente. */
const COM_NEGOCIACAO: EtapaCliente[] = ['NEGOCIACAO_INICIADA', 'FINANCIAMENTO', 'INCONFORME', 'CONFORME']

function cartaoDoExistente(detalhe: DetalheLido, cpf: string): ClienteExistente {
	const corretor = detalhe.responsaveis.find(r => r.papel === 'CORRETOR')?.nome
	const interesses = detalhe.contagem.interesses
	const negociacao = COM_NEGOCIACAO.includes(detalhe.cliente.etapa)
		? '1 negociação ativa'
		: 'Sem negociação ativa'
	return {
		nome: detalhe.cliente.nome,
		detalhe: corretor ? `${cpf} · carteira de ${corretor}` : `${cpf} · sem corretor`,
		quando: `Cadastrado em ${data(detalhe.cliente.desdeEm)}`,
		resumo: `${negociacao} · ${interesses === 1 ? '1 interesse' : `${interesses} interesses`}`,
		etapa: ETAPA_CLIENTE[detalhe.cliente.etapa].rotulo,
	}
}

/**
 * B14 ligada à API: valida, cria com o consentimento, mostra o desfecho da consulta de crédito, trata
 * o CPF repetido e oferece o lead. O cliente nasce na carteira do corretor que cadastra.
 */
export function NovoClienteConectada({
	iniciais,
	doGerente = false,
}: {
	iniciais: string
	doGerente?: boolean
}) {
	const [valores, setValores] = useState<ValoresDoCadastro>(VAZIO)
	const [estado, setEstado] = useState<EstadoDoCadastro>({ tipo: 'formulario' })
	const [erro, setErro] = useState<string>()
	const [clienteId, setClienteId] = useState<string>()
	const [existenteId, setExistenteId] = useState<string>()
	/** "Abrir um lead": a linha gira; a ref trava o segundo clique no mesmo tick. */
	const [abrindo, setAbrindo] = useState(false)
	const abrindoLead = useRef(false)

	const mudar = (campo: CampoDoCliente, valor: string) => {
		const mascarado =
			campo === 'cpf' ? mascararCpf(valor) : campo === 'telefone' ? mascararTelefone(valor) : valor
		setValores(v => ({ ...v, [campo]: mascarado }))
		// Corrigir um campo tira a pendência dele; o resto continua marcado até o próximo "Criar".
		if (estado.tipo === 'invalido' && estado.erros[campo]) {
			const { [campo]: _corrigido, ...restantes } = estado.erros
			setEstado(
				Object.keys(restantes).length ? { tipo: 'invalido', erros: restantes } : { tipo: 'formulario' },
			)
		}
		if (estado.tipo === 'cpf-existente' && campo === 'cpf') setEstado({ tipo: 'formulario' })
	}

	const consentir = (marcado: boolean) => {
		setValores(v => ({ ...v, consentimento: marcado }))
		if (marcado && estado.tipo === 'invalido' && estado.erros.consentimento) {
			const { consentimento: _confirmado, ...restantes } = estado.erros
			setEstado(
				Object.keys(restantes).length ? { tipo: 'invalido', erros: restantes } : { tipo: 'formulario' },
			)
		}
	}

	/**
	 * A14.1 · o cartão do cliente que já tem o CPF. O id vem no próprio 409 do cadastro (fase 1C),
	 * e a tela não procura mais pelo CPF. O cartão sai da leitura da A04, que o corretor também lê
	 * na carteira dele (B16).
	 */
	const mostrarExistente = async (id: string) => {
		const detalhe = await chamarApi<DetalheLido>(`/hub/admin/clientes/${id}`)
		setExistenteId(id)
		setEstado({ tipo: 'cpf-existente', existente: cartaoDoExistente(detalhe, valores.cpf) })
	}

	const criar = async () => {
		setErro(undefined)
		const erros = validarCadastro(valores)
		if (Object.keys(erros).length) {
			setEstado({ tipo: 'invalido', erros })
			return
		}
		setEstado({ tipo: 'criando' })
		try {
			const criado = await chamarApi<CadastroFeito>('/clientes', {
				metodo: 'POST',
				corpo: corpoDoCadastro(valores),
			})
			// Teste de 28/09: sem nada a ler sobre o crédito, o cadastro já abre o cliente.
			if (criado.resultado === null || criado.resultado === 'LIBERADO') {
				navegar(`/dwhub/clientes/${criado.clienteId}`)
				return
			}
			setClienteId(criado.clienteId)
			setEstado({ tipo: 'criado', credito: criado.resultado })
		} catch (e) {
			const codigo = e instanceof ErroDaApi ? e.codigo : null
			const repetido = cpfRepetido(codigo, e instanceof ErroDaApi ? e.detalhes : {})
			if (repetido?.tipo === 'na-carteira') {
				await mostrarExistente(repetido.clienteId).catch(() => {
					setEstado({ tipo: 'formulario' })
					setErro('Esse CPF já tem cadastro, mas não deu para abrir o cliente agora.')
				})
				return
			}
			if (repetido?.tipo === 'fora-da-carteira') {
				setEstado({ tipo: 'invalido', erros: { cpf: CPF_DE_OUTRA_CARTEIRA } })
				return
			}
			if (repetido?.tipo === 'sem-id') {
				setEstado({ tipo: 'formulario' })
				setErro('Esse CPF já tem cadastro, mas não deu para abrir o cliente agora.')
				return
			}
			// A tela já exige a caixa; isto só cobre um envio que escapou dela.
			if (codigo === 'CONSENTIMENTO_OBRIGATORIO') {
				setEstado({
					tipo: 'invalido',
					erros: { consentimento: validarCadastro({ ...valores, consentimento: false }).consentimento },
				})
				return
			}
			setEstado({ tipo: 'formulario' })
			setErro(
				codigo === 'ENTRADA_INVALIDA'
					? 'A API recusou algum campo. Confira os dados e tente de novo.'
					: codigo === 'SEM_CORRETOR_ATIVO'
						? 'Não há corretor ativo para receber o cliente. Ative um corretor na Equipe e tente de novo.'
						: 'Não deu para criar o cliente agora. Nada foi salvo — tente de novo.',
			)
		}
	}

	const leadAberto = (atual: EstadoDoCadastro): EstadoDoCadastro =>
		atual.tipo === 'criado' ? { ...atual, leadAberto: true } : atual

	const irParaCliente = (id: string | undefined) => id && navegar(`/dwhub/clientes/${id}`)

	const abrirLead = async () => {
		if (!clienteId || abrindoLead.current) return
		abrindoLead.current = true
		setAbrindo(true)
		setErro(undefined)
		try {
			await chamarApi('/leads', { metodo: 'POST', corpo: { clienteId } })
			setEstado(leadAberto)
		} catch (e) {
			if (e instanceof ErroDaApi && e.codigo === 'LEAD_JA_ABERTO') {
				setEstado(leadAberto)
				return
			}
			setErro('Não deu para abrir o lead agora. O cliente já está salvo — tente de novo.')
		} finally {
			abrindoLead.current = false
			setAbrindo(false)
		}
	}

	/** "Cadastrar outro" (A14.5) e a mesma ação por trás do botão da navbar quando já se está no cadastro. */
	const cadastrarOutro = () => {
		setValores(VAZIO)
		setClienteId(undefined)
		setErro(undefined)
		setEstado({ tipo: 'formulario' })
	}

	return (
		<NovoCliente
			iniciais={iniciais}
			doGerente={doGerente}
			valores={valores}
			estado={estado}
			erro={erro}
			aoMudar={mudar}
			aoConsentir={consentir}
			aoCriar={criar}
			aoCancelar={() => navegar('/dwhub/clientes')}
			aoVoltar={() => setEstado({ tipo: 'formulario' })}
			aoAbrirExistente={() => irParaCliente(existenteId)}
			aoAbrirLead={abrirLead}
			abrindoLead={abrindo}
			// O corretor escolhe a unidade na B10; o Gerente não opera o funil, e abre o cliente.
			aoRegistrarInteresse={() =>
				doGerente ? irParaCliente(clienteId) : clienteId && navegar(`/dwhub/imoveis?cliente=${clienteId}`)
			}
			aoAbrirCliente={() => irParaCliente(clienteId)}
			aoCadastrarOutro={cadastrarOutro}
			aoNovoCliente={estado.tipo === 'criado' ? cadastrarOutro : undefined}
		/>
	)
}
