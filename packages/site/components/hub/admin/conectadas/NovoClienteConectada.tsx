'use client'

import { UserPlus } from 'lucide-react'
import { useState } from 'react'
import { chamarApi, ErroDaApi, useLeitura } from '@/lib/hub/api'
import {
	mascararCpf,
	mascararTelefone,
	somenteDigitos,
	type ValoresDoCadastro,
	validarCadastro,
} from '@/lib/hub/cadastroDeCliente'
import { data } from '@/lib/hub/formatar'
import { EstadoDaTela } from '../../EstadoDaTela'
import { ETAPA_CLIENTE, type EtapaCliente } from '../../etapas'
import {
	type CampoDoCliente,
	type ClienteExistente,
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

const VAZIO: ValoresDoCadastro = { nome: '', cpf: '', telefone: '', email: '', corretorId: '' }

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
		cadastradoEm: data(detalhe.cliente.desdeEm),
		resumo: `${negociacao} · ${interesses === 1 ? '1 interesse' : `${interesses} interesses`}`,
		etapa: ETAPA_CLIENTE[detalhe.cliente.etapa].rotulo,
	}
}

const irPara = (href: string) => {
	window.location.href = href
}

/** A14 ligada à API: valida, cria, trata o CPF repetido e oferece o lead. */
export function NovoClienteConectada({ iniciais }: { iniciais: string }) {
	const equipe = useLeitura<EquipeLida>('/equipe?limite=200')
	const [valores, setValores] = useState<ValoresDoCadastro>(VAZIO)
	const [estado, setEstado] = useState<EstadoDoCadastro>({ tipo: 'formulario' })
	const [erro, setErro] = useState<string>()
	const [clienteId, setClienteId] = useState<string>()
	const [existenteId, setExistenteId] = useState<string>()

	const navbar = { ativa: 'clientes' as const, iniciais, acao: { rotulo: 'Novo cliente', icone: UserPlus } }
	if (equipe.estado !== 'pronta') {
		return <EstadoDaTela navbar={navbar} erro={equipe.estado === 'erro' ? equipe.erro : undefined} />
	}

	const corretores = equipe.dados.equipe
		.filter(m => m.papel === 'CORRETOR' && m.ativo)
		.map(m => ({ valor: m.id, rotulo: m.nome }))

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

	const mostrarExistente = async () => {
		const { id } = await chamarApi<{ id: string }>(
			`/hub/admin/clientes/por-cpf?cpf=${somenteDigitos(valores.cpf)}`,
		)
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
			const criado = await chamarApi<{ clienteId: string }>('/clientes', {
				metodo: 'POST',
				corpo: {
					nome: valores.nome.trim(),
					cpf: somenteDigitos(valores.cpf),
					telefone: somenteDigitos(valores.telefone),
					email: valores.email.trim(),
					corretorId: valores.corretorId,
				},
			})
			setClienteId(criado.clienteId)
			setEstado({ tipo: 'criado' })
		} catch (e) {
			const codigo = e instanceof ErroDaApi ? e.codigo : null
			if (codigo === 'CLIENTE_JA_CADASTRADO') {
				await mostrarExistente().catch(() => {
					setEstado({ tipo: 'formulario' })
					setErro('Esse CPF já tem cadastro, mas não deu para abrir o cliente agora.')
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

	const abrirLead = async () => {
		if (!clienteId) return
		setErro(undefined)
		try {
			await chamarApi('/leads', { metodo: 'POST', corpo: { clienteId } })
			setEstado({ tipo: 'criado', leadAberto: true })
		} catch (e) {
			if (e instanceof ErroDaApi && e.codigo === 'LEAD_JA_ABERTO') {
				setEstado({ tipo: 'criado', leadAberto: true })
				return
			}
			setErro('Não deu para abrir o lead agora. O cliente já está salvo — tente de novo.')
		}
	}

	return (
		<NovoCliente
			iniciais={iniciais}
			valores={valores}
			corretores={corretores}
			estado={estado}
			erro={erro}
			aoMudar={mudar}
			aoCriar={criar}
			aoCancelar={() => irPara('/dwhub/clientes')}
			aoVoltar={() => setEstado({ tipo: 'formulario' })}
			aoAbrirExistente={() => existenteId && irPara(`/dwhub/clientes/${existenteId}`)}
			aoAbrirLead={abrirLead}
			// Registrar interesse pelo Hub ainda não tem rota: leva para o cliente, onde ele vai morar.
			aoRegistrarInteresse={() => clienteId && irPara(`/dwhub/clientes/${clienteId}`)}
			aoAbrirCliente={() => clienteId && irPara(`/dwhub/clientes/${clienteId}`)}
			aoCadastrarOutro={() => {
				setValores(VAZIO)
				setClienteId(undefined)
				setErro(undefined)
				setEstado({ tipo: 'formulario' })
			}}
		/>
	)
}
