'use client'

import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useLeitura } from '@/lib/hub/api'
import { diaMes } from '@/lib/hub/formatar'
import { EstadoDaTela } from '../../EstadoDaTela'
import { type AbaDePedidos, PedidosDoTitular } from '../PedidosDoTitular'
import { type EstadoDoPedido, TIPO_DO_PEDIDO, type TipoDoPedido } from '../rotulosDoPedido'
import { RegistrarPedidoConectado } from './RegistrarPedidoConectado'

/** O que `GET /hub/admin/pedidos-do-titular` devolve (FilaDePedidosDoTitularOutputSchema, na API). */
interface FilaLida {
	indicadores: {
		abertos: number
		aguardandoTitular: number
		vencemEmAte3Dias: number
		proximoVencimento: Date | null
		respondidosNoMes: number
		recusadosNoMes: number
	}
	abas: Record<AbaDePedidos, number>
	pedidos: {
		id: string
		titular: string | null
		ehLead: boolean
		tipo: TipoDoPedido
		canal: 'WHATSAPP' | 'EMAIL' | 'TELEFONE'
		recebidoEm: Date
		diasRestantes: number | null
		pausado: boolean
		estado: EstadoDoPedido
	}[]
}

const URGENTE_EM_DIAS = 3
const TIPOS = Object.keys(TIPO_DO_PEDIDO) as TipoDoPedido[]
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** "sexta, 25/09", no dia civil de Fortaleza. */
function diaDaSemana(instante: Date): string {
	const semana = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'America/Fortaleza' })
		.format(instante)
		.split('-')[0]
	return `${semana}, ${diaMes(instante)}`
}

function prazo(p: FilaLida['pedidos'][number]): { prazo: string; tomDoPrazo?: 'urgente' | 'pausado' } {
	if (p.pausado) return { prazo: 'pausado', tomDoPrazo: 'pausado' }
	if (p.diasRestantes === null) return { prazo: '—' }
	if (p.diasRestantes < 0) return { prazo: 'vencido', tomDoPrazo: 'urgente' }
	const texto = `${p.diasRestantes} d`
	return p.diasRestantes <= URGENTE_EM_DIAS ? { prazo: texto, tomDoPrazo: 'urgente' } : { prazo: texto }
}

/**
 * A15 ligada à API. O filtro de tipo passa pelos quatro tipos a cada clique — o pen desenha o
 * gatilho, não o menu. "Registrar pedido" abre o diálogo A15.1; `registrar` já abre com ele (é
 * como o detalhe A16 manda de volta para cá).
 */
export function PedidosDoTitularConectada({
	iniciais,
	registrar = false,
}: {
	iniciais: string
	registrar?: boolean
}) {
	const [registrando, setRegistrando] = useState(registrar)
	const aoRegistrar = () => setRegistrando(true)
	const [aba, setAba] = useState<AbaDePedidos>('TODOS')
	const [tipo, setTipo] = useState<TipoDoPedido | null>(null)
	const [busca, setBusca] = useState('')
	const consulta = new URLSearchParams({ aba, ...(tipo ? { tipo } : {}), ...(busca ? { busca } : {}) })
	const leitura = useLeitura<FilaLida>(`/hub/admin/pedidos-do-titular?${consulta}`)

	const navbar = { iniciais, acao: { rotulo: 'Registrar pedido', icone: Plus, aoClicar: aoRegistrar } }
	if (leitura.estado !== 'pronta')
		return <EstadoDaTela navbar={navbar} erro={leitura.estado === 'erro' ? leitura.erro : undefined} />

	const { indicadores: i, abas, pedidos } = leitura.dados
	const proximoTipo = () =>
		setTipo(
			atual => (atual === null ? TIPOS[0] : (TIPOS[TIPOS.indexOf(atual) + 1] ?? null)) as TipoDoPedido | null,
		)

	return (
		<PedidosDoTitular
			iniciais={iniciais}
			filtroDeTipo={tipo ? TIPO_DO_PEDIDO[tipo] : 'Todos os tipos'}
			aoFiltrarTipo={proximoTipo}
			aoRegistrar={aoRegistrar}
			dialogo={registrando ? <RegistrarPedidoConectado aoFechar={() => setRegistrando(false)} /> : null}
			abertos={{
				valor: i.abertos,
				detalhe: `${i.aguardandoTitular} aguardando resposta do titular`,
			}}
			vencendo={{
				valor: i.vencemEmAte3Dias,
				detalhe: i.proximoVencimento
					? `O mais antigo vence ${diaDaSemana(new Date(i.proximoVencimento))}`
					: 'Nenhum pedido correndo',
			}}
			respondidosNoMes={{
				valor: i.respondidosNoMes,
				detalhe: `${plural(i.recusadosNoMes, 'recusado', 'recusados')}, com motivo`,
			}}
			contagem={abas}
			abaAtiva={aba}
			aoTrocarAba={setAba}
			busca={busca}
			aoBuscar={setBusca}
			pedidos={pedidos.map(p => ({
				id: p.id,
				titular: `${p.titular ?? 'Titular sem nome'}${p.ehLead ? ' · lead' : ''}`,
				tipo: p.tipo,
				canal: p.canal,
				recebidoEm: diaMes(p.recebidoEm),
				estado: p.estado,
				href: `/dwhub/pedidos-do-titular/${p.id}`,
				...prazo(p),
			}))}
		/>
	)
}
