'use client'

import { UserPlus } from 'lucide-react'
import { useState } from 'react'
import { chamarApi, ErroDaApi, useLeitura } from '@/lib/hub/api'
import {
	type ClienteDaCarteira,
	CPF_DE_OUTRA_CARTEIRA,
	cartaoDaCarteira,
	corpoDoCadastro,
	cpfRepetido,
	mascararCpf,
	mascararTelefone,
	type QuemCadastra,
	type ValoresDoCadastro,
	validarCadastro,
} from '@/lib/hub/cadastroDeCliente'
import { data } from '@/lib/hub/formatar'
import { NAVBAR_DO_CORRETOR } from '../../corretor/conectadas/navbar'
import { EstadoDaTela } from '../../EstadoDaTela'
import { ETAPA_CLIENTE, type EtapaCliente } from '../../etapas'
import {
	type CampoDoCliente,
	type ClienteExistente,
	type CreditoDoCadastro,
	type EstadoDoCadastro,
	NovoCliente,
} from '../NovoCliente'

/** O que `GET /equipe` devolve, no que a tela usa (ListarEquipeOutputSchema, na API). */
interface EquipeLida {
	equipe: { id: string; nome: string; papel: string; ativo: boolean }[]
}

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
	corretorId: '',
	consentimento: false,
}

/** Etapas em que o cliente tem uma negociação viva — só pode haver uma por cliente. */
const COM_NEGOCIACAO: EtapaCliente[] = ['NEGOCIACAO_INICIADA', 'FINANCIAMENTO', 'PENDENCIA']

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

const irPara = (href: string) => {
	window.location.href = href
}

/**
 * A14 (administrador) e B14 (corretor) ligadas à API: valida, cria com o consentimento, mostra o
 * desfecho da consulta de crédito, trata o CPF repetido e oferece o lead.
 */
export function NovoClienteConectada({ iniciais, quem }: { iniciais: string; quem: QuemCadastra }) {
	const doCorretor = quem === 'CORRETOR'
	// O corretor não escolhe responsável, e a equipe não é leitura dele.
	const equipe = useLeitura<EquipeLida>(doCorretor ? null : '/equipe?limite=200')
	const [valores, setValores] = useState<ValoresDoCadastro>(VAZIO)
	const [estado, setEstado] = useState<EstadoDoCadastro>({ tipo: 'formulario' })
	const [erro, setErro] = useState<string>()
	const [clienteId, setClienteId] = useState<string>()
	const [existenteId, setExistenteId] = useState<string>()

	const navbar = {
		ativa: 'clientes' as const,
		iniciais,
		...(doCorretor ? NAVBAR_DO_CORRETOR : {}),
		acao: { rotulo: 'Novo cliente', icone: UserPlus },
	}
	if (!doCorretor && equipe.estado !== 'pronta') {
		return <EstadoDaTela navbar={navbar} erro={equipe.estado === 'erro' ? equipe.erro : undefined} />
	}

	const corretores =
		equipe.estado === 'pronta'
			? equipe.dados.equipe
					.filter(m => m.papel === 'CORRETOR' && m.ativo)
					.map(m => ({ valor: m.id, rotulo: m.nome }))
			: []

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
	 * e a tela não procura mais pelo CPF. O administrador lê a A04 (`/hub/admin/clientes/:id`); o
	 * corretor, a própria carteira, que é o que ele alcança.
	 */
	const mostrarExistente = async (id: string) => {
		let existente: ClienteExistente
		if (doCorretor) {
			const carteira = await chamarApi<{ clientes: ClienteDaCarteira[] }>('/hub/corretor/clientes')
			const cliente = carteira.clientes.find(c => c.id === id)
			if (!cliente) throw new Error('cliente fora da carteira lida')
			existente = cartaoDaCarteira(cliente)
		} else {
			existente = cartaoDoExistente(await chamarApi<DetalheLido>(`/hub/admin/clientes/${id}`), valores.cpf)
		}
		setExistenteId(id)
		setEstado({ tipo: 'cpf-existente', existente })
	}

	const criar = async () => {
		setErro(undefined)
		const erros = validarCadastro(valores, quem)
		if (Object.keys(erros).length) {
			setEstado({ tipo: 'invalido', erros })
			return
		}
		setEstado({ tipo: 'criando' })
		try {
			const criado = await chamarApi<CadastroFeito>('/clientes', {
				metodo: 'POST',
				corpo: corpoDoCadastro(valores, quem),
			})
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
			// O administrador alcança todos e não recebe este; o ramo é do corretor, quando a tela for dele.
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
					erros: { consentimento: validarCadastro({ ...valores, consentimento: false }, quem).consentimento },
				})
				return
			}
			if (codigo === 'CORRETOR_INVALIDO') {
				setEstado({
					tipo: 'invalido',
					erros: {
						corretorId: {
							mensagem: 'Esse corretor não está mais ativo. Escolha outro.',
							pendencia: 'Corretor inativo',
						},
					},
				})
				return
			}
			setEstado({ tipo: 'formulario' })
			setErro(
				codigo === 'ENTRADA_INVALIDA'
					? 'A API recusou algum campo. Confira os dados e tente de novo.'
					: 'Não deu para criar o cliente agora. Nada foi salvo — tente de novo.',
			)
		}
	}

	const leadAberto = (atual: EstadoDoCadastro): EstadoDoCadastro =>
		atual.tipo === 'criado' ? { ...atual, leadAberto: true } : atual

	/**
	 * O detalhe do cliente (`/dwhub/clientes/:id`) ainda é só do administrador; o corretor volta para a
	 * carteira, onde o cliente recém-criado aparece.
	 */
	const irParaCliente = (id: string | undefined) =>
		id && irPara(doCorretor ? '/dwhub/clientes' : `/dwhub/clientes/${id}`)

	const abrirLead = async () => {
		if (!clienteId) return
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
		}
	}

	return (
		<NovoCliente
			iniciais={iniciais}
			quem={quem}
			valores={valores}
			corretores={corretores}
			estado={estado}
			erro={erro}
			aoMudar={mudar}
			aoConsentir={consentir}
			aoCriar={criar}
			aoCancelar={() => irPara('/dwhub/clientes')}
			aoVoltar={() => setEstado({ tipo: 'formulario' })}
			aoAbrirExistente={() => irParaCliente(existenteId)}
			aoAbrirLead={abrirLead}
			// Registrar interesse pelo Hub ainda não tem rota: leva para o cliente, onde ele vai morar.
			aoRegistrarInteresse={() => irParaCliente(clienteId)}
			aoAbrirCliente={() => irParaCliente(clienteId)}
			aoCadastrarOutro={() => {
				setValores(VAZIO)
				setClienteId(undefined)
				setErro(undefined)
				setEstado({ tipo: 'formulario' })
			}}
		/>
	)
}
