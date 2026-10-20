'use client'

import { Ban, CircleCheck, Undo2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import { navegar } from '@/lib/hub/navegacao'
import {
	agirNaPreAprovacao,
	destinoDeAtribuirCorretor,
	estadoDoBloco,
	linhasDaPreAprovacao,
	type PreAprovacaoLida,
} from '@/lib/hub/preAprovacao'
import { DialogoDeMotivo, motivoEmBranco } from '../../DialogoDeMotivo'
import { DialogoDoDocumento } from '../../Visualizador'
import { PreAprovacao } from '../PreAprovacao'

type Pedido = { tipo: 'devolver'; id: string } | { tipo: 'recusar' } | { tipo: 'liberar' }

/** O caminho da leitura do bloco: a chave do `useLeitura`, que toda escrita relê. */
export const caminhoDaPreAprovacao = (clienteId: string) => `/pre-aprovacoes/${clienteId}`

const DIALOGO = {
	devolver: {
		icone: Undo2,
		tom: 'danger',
		titulo: 'Devolver o documento',
		rotulo: 'Devolver',
		texto: 'O cliente recebe o motivo no app e manda de novo.',
	},
	recusar: {
		icone: Ban,
		tom: 'danger',
		titulo: 'Recusar a pré-aprovação',
		rotulo: 'Recusar',
		texto: 'O cliente vê os imóveis, mas a negociação não abre. A corretora fala com ele.',
	},
	liberar: {
		icone: CircleCheck,
		tom: 'green',
		titulo: 'Liberar depois da conversa',
		rotulo: 'Liberar',
		texto: 'A conta do cliente fica liberada no app.',
	},
} as const

/**
 * O bloco da pré-aprovação do app na ficha do cliente (task 29, frente 4): o corretor da carteira confere e devolve
 * (R1; o "Aprovar" do desenho só confere, ruling da 29-G), o corretor ou o Gerente recusa, e o Gerente libera a
 * recusada (R3). O cliente sem jornada (o do Hub) dá 404, e o bloco some. Toda escrita relê as leituras abertas
 * (`chamarApi`), então a ficha (o "espera a pré-aprovação") acompanha.
 */
export function PreAprovacaoConectada({ clienteId }: { clienteId: string }) {
	const leitura = useLeitura<PreAprovacaoLida | null>(caminhoDaPreAprovacao(clienteId), {
		vazioNaFalha: null,
	})
	const [ocupado, setOcupado] = useState<string | null>(null)
	const agindoAgora = useRef(false)
	const regiao = useRef<HTMLDivElement>(null)
	const [erro, setErro] = useState<string>()
	const [pedido, setPedido] = useState<Pedido | null>(null)
	const [motivo, setMotivo] = useState('')
	const [aberto, setAberto] = useState<{ id: string; titulo: string; nomeArquivo: string } | null>(null)
	const dados = leitura.estado === 'pronta' ? leitura.dados : null
	if (!dados || !estadoDoBloco(dados)) return null

	const agir = async (chave: string, caminho: string, corpo: object) => {
		// a ref trava o segundo clique no mesmo tick, que o estado `ocupado` deixava passar
		if (agindoAgora.current) return
		agindoAgora.current = true
		setOcupado(chave)
		setErro(undefined)
		try {
			// o controle gira até a linha nova estar na tela; o 409 de linha velha também relê e fecha o diálogo
			const r = await agirNaPreAprovacao(
				() => chamarApi(caminho, { metodo: 'POST', corpo }),
				leitura.recarregarComResultado,
			)
			if (r.ok || r.fecharDialogo) {
				setPedido(null)
				setMotivo('')
			}
			if (!r.ok) setErro(r.erro)
		} finally {
			agindoAgora.current = false
			setOcupado(null)
			// o "Aprovar" conferido sai da linha relida: o foco do teclado não cai no começo da página
			requestAnimationFrame(() => {
				if (document.activeElement === document.body) regiao.current?.focus()
			})
		}
	}

	const confirmar = () => {
		if (!pedido || motivoEmBranco(motivo)) return
		if (pedido.tipo === 'devolver')
			return void agir(pedido.id, `/pre-aprovacoes/documentos/${pedido.id}/devolucao`, { motivo })
		if (pedido.tipo === 'recusar')
			return void agir('recusa', `/pre-aprovacoes/${clienteId}/recusa`, { motivo })
		return void agir('liberacao', `/pre-aprovacoes/${clienteId}/liberacao`, { motivo })
	}

	const pedir = (novo: Pedido) => {
		setErro(undefined)
		setMotivo('')
		setPedido(novo)
	}

	const ver = (id: string) => {
		const documento = dados.documentos.find(d => d.id === id)
		const linha = linhasDaPreAprovacao(dados).find(l => l.id === id)
		if (documento && linha) setAberto({ id, titulo: linha.nome, nomeArquivo: documento.nomeArquivo })
	}

	const dialogo = pedido ? DIALOGO[pedido.tipo] : null
	return (
		<>
			{/* a região que recebe o foco quando a ação tira da tela o botão que a pessoa usou */}
			<div ref={regiao} tabIndex={-1} className="dwhub-pre-aprovacao-regiao">
				<PreAprovacao
					leitura={dados}
					ocupado={ocupado}
					erro={pedido ? undefined : erro}
					aoVer={ver}
					aoConferir={id => void agir(id, `/pre-aprovacoes/documentos/${id}/conferencia`, {})}
					aoDevolver={id => pedir({ tipo: 'devolver', id })}
					aoRecusar={() => pedir({ tipo: 'recusar' })}
					aoLiberar={() => pedir({ tipo: 'liberar' })}
					// J1: só o Gerente lê o cliente sem corretor; ele envia o lead a um corretor (task 63)
					aoAtribuirCorretor={
						dados.semCorretor && dados.leadId
							? () => navegar(destinoDeAtribuirCorretor(dados.nome))
							: undefined
					}
				/>
			</div>
			{pedido && dialogo ? (
				<DialogoDeMotivo
					icone={dialogo.icone}
					tom={dialogo.tom}
					titulo={dialogo.titulo}
					subtitulo={dados.nome ?? 'Cliente sem nome'}
					acao={{ rotulo: dialogo.rotulo, icone: dialogo.icone }}
					texto={dialogo.texto}
					motivo={motivo}
					enviando={ocupado !== null}
					erro={erro}
					aoMudarMotivo={setMotivo}
					aoCancelar={() => {
						setPedido(null)
						setMotivo('')
						setErro(undefined)
					}}
					aoConfirmar={confirmar}
					// devolver, recusar e liberar tiram da tela o botão que abriu o diálogo: o foco volta ao bloco
					focoDeRetorno={() => regiao.current}
				/>
			) : null}
			{aberto ? (
				<DialogoDoDocumento
					id={aberto.id}
					titulo={aberto.titulo}
					nomeArquivo={aberto.nomeArquivo}
					aoFechar={() => setAberto(null)}
				/>
			) : null}
		</>
	)
}
