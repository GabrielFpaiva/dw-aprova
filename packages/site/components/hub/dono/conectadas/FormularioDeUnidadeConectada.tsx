'use client'

import { Plus } from 'lucide-react'
import { useState } from 'react'
import { chamarApi, ErroDaApi, useLeitura } from '@/lib/hub/api'
import {
	type CampoDaUnidade,
	caminhoDasUnidades,
	corpoDaUnidade,
	ehDuplicata,
	erroDeUnidadeDuplicada,
	UNIDADE_VAZIA,
	type UnidadeLida,
	type ValoresDaUnidade,
	validarUnidade,
	valoresDaUnidade,
	valorMexeEmNegociacao,
} from '@/lib/hub/cadastroDoEstoque'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { navegar, relerLeituras } from '@/lib/hub/navegacao'
import { EstadoDaTela } from '../../EstadoDaTela'
import type { EstadoDoFormulario } from '../FormularioDeEmpreendimento'
import { FormularioDeUnidade } from '../FormularioDeUnidade'

const AVISO: Partial<Record<UnidadeLida['estado'], string>> = {
	EM_NEGOCIACAO:
		'Esta unidade está em negociação. O valor dela é o valor da negociação: mudar aqui muda o que o cliente está negociando.',
	RESERVADA:
		'Esta unidade está reservada. O valor dela é o valor da negociação: mudar aqui muda o que o cliente reservou.',
	VENDIDA: 'Esta unidade já foi vendida. Mudar o valor aqui reescreve o valor da venda no Hub.',
}

function Formulario({
	iniciais,
	empreendimento,
	lida,
}: {
	iniciais: string
	empreendimento: { id: string; nome: string }
	/** Na edição, a unidade como está salva; no cadastro, nada. */
	lida?: UnidadeLida
}) {
	const [valores, setValores] = useState<ValoresDaUnidade>(lida ? valoresDaUnidade(lida) : UNIDADE_VAZIA)
	const [estado, setEstado] = useState<EstadoDoFormulario<CampoDaUnidade>>({ tipo: 'formulario' })
	const [erro, setErro] = useState<string>()
	const voltar = `/dwhub/imoveis/${empreendimento.id}`

	const mudar = (campo: CampoDaUnidade, valor: string) => {
		setValores(v => ({ ...v, [campo]: valor }))
		setEstado(atual => {
			if (atual.tipo !== 'invalido') return atual
			const restantes = { ...atual.erros }
			delete restantes[campo]
			// A duplicata é de bloco e número juntos e mora no número: mexer no bloco também a tira.
			if (campo === 'bloco' && ehDuplicata(restantes.numero)) delete restantes.numero
			return Object.keys(restantes).length ? { tipo: 'invalido', erros: restantes } : { tipo: 'formulario' }
		})
	}

	const salvar = async () => {
		setErro(undefined)
		const erros = validarUnidade(valores)
		if (Object.keys(erros).length) {
			setEstado({ tipo: 'invalido', erros })
			return
		}
		setEstado({ tipo: 'salvando' })
		const corpo = corpoDaUnidade(empreendimento.id, valores)
		try {
			if (lida) await chamarApi(`/unidades/${lida.id}`, { metodo: 'PUT', corpo })
			else await chamarApi('/unidades', { metodo: 'POST', corpo })
			await relerLeituras([caminhoDasUnidades(empreendimento.id)])
			navegar(voltar)
		} catch (e) {
			const codigo = e instanceof ErroDaApi ? e.codigo : null
			if (codigo === 'UNIDADE_DUPLICADA') {
				setEstado({ tipo: 'invalido', erros: erroDeUnidadeDuplicada(valores) })
				return
			}
			setEstado({ tipo: 'formulario' })
			setErro(
				codigo === 'ENTRADA_INVALIDA'
					? 'A API recusou algum campo. Confira os dados e tente de novo.'
					: codigo === 'EMPREENDIMENTO_NAO_ENCONTRADO'
						? 'Esse empreendimento não existe mais. Volte para Imóveis.'
						: codigo === 'UNIDADE_NAO_ENCONTRADA'
							? 'Essa unidade não existe mais. Volte para a lista de unidades.'
							: 'Não deu para salvar agora. Nada foi salvo — tente de novo.',
			)
		}
	}

	return (
		<FormularioDeUnidade
			iniciais={iniciais}
			empreendimento={{ nome: empreendimento.nome }}
			editando={lida ? { nome: `${lida.bloco} · ${lida.numero}` } : undefined}
			avisoDeNegociacao={lida && valorMexeEmNegociacao(lida.estado) ? AVISO[lida.estado] : undefined}
			valores={valores}
			estado={estado}
			erro={erro}
			aoMudar={mudar}
			aoSalvar={salvar}
			aoCancelar={() => navegar(voltar)}
			aoNovaUnidade={lida ? () => navegar(`${voltar}/unidades/nova`) : undefined}
		/>
	)
}

interface EmpreendimentoLido {
	empreendimento: { id: string; nome: string }
}

/**
 * Cadastro (`unidadeId` ausente) e edição de unidade. A API não tem leitura de uma unidade só: a
 * edição acha a dela na lista do empreendimento.
 */
export function FormularioDeUnidadeConectada({
	iniciais,
	empreendimentoId,
	unidadeId,
}: {
	iniciais: string
	empreendimentoId: string
	unidadeId?: string
}) {
	const empreendimento = useLeitura<EmpreendimentoLido>(`/empreendimentos-admin/${empreendimentoId}`)
	const unidades = useLeitura<{ unidades: UnidadeLida[] }>(
		unidadeId ? `/empreendimentos-admin/${empreendimentoId}/unidades` : null,
	)
	// Congela o que foi lido: recarregar não apaga o que se está digitando. Semeado na renderização,
	// e não num efeito, que piscava um quadro de esqueleto com a leitura já no cache (anexo B, A8).
	const [lida, setLida] = useState<UnidadeLida | null>()
	if (unidadeId && unidades.estado === 'pronta' && lida === undefined)
		setLida(unidades.dados.unidades.find(u => u.id === unidadeId) ?? null)

	const pronto = empreendimento.estado === 'pronta' && (!unidadeId || lida)
	if (!pronto || empreendimento.estado !== 'pronta') {
		const falha =
			empreendimento.estado === 'erro'
				? empreendimento.erro
				: unidades.estado === 'erro'
					? unidades.erro
					: lida === null
						? new Error('unidade não encontrada')
						: undefined
		const navbar = { ativa: 'imoveis' as const, iniciais, acao: { rotulo: 'Nova unidade', icone: Plus } }
		return <EstadoDaTela forma={ESQUELETO_DA_TELA.UNIDADE} navbar={navbar} erro={falha} />
	}
	const { id, nome } = empreendimento.dados.empreendimento
	return <Formulario iniciais={iniciais} empreendimento={{ id, nome }} lida={lida ?? undefined} />
}
