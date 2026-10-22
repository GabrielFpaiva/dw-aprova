import type { Meta, StoryObj } from '@storybook/react-vite'
import type { ItemDosMeusDocumentos, MeuFinanciamento, MinhaNegociacao } from '../api/tipos'
import { linhaDoTempo } from '../lib/compra'
import { contatoDoCorretor } from '../lib/corretor'
import predio from './fotos-de-exemplo/predio.jpg'
import {
	CartaoDoCorretor,
	MinhaCompraInteresse,
	MinhaCompraNegociacao,
	MinhaCompraVazia,
} from './MinhaCompra'

/** A barra de status do quadro é pintada com o topo, como no pen (task 117). */
const meta: Meta = { title: 'Compra/Minha compra', parameters: { fundoDaBarraDeStatus: 'bg-green-soft' } }
export default meta

const aoIr = () => {}

const NEGOCIACAO: MinhaNegociacao = {
	id: 'n1',
	etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
	empreendimentoId: 'e1',
	preferenciaAndar: 'TERREO',
	unidadeId: null,
	bloco: null,
	numero: null,
	valor: '189000.00',
	corretor: { primeiroNome: 'Corretor', whatsapp: '83999124477' },
	atualizadoEm: '2026-10-18T15:00:00.000Z',
}
const EMPREENDIMENTO = { nome: 'Residencial Jardim Sul', bairro: 'Mangabeira', foto: predio }
const FINANCIAMENTO: MeuFinanciamento = {
	situacao: 'EM_ANDAMENTO',
	valorUnidade: '189000.00',
	entrada: '18900.00',
	parcelaEstimada: '620.00',
	atualizadoEm: '2026-10-18T15:00:00.000Z',
}
const FALTA_O_EXTRATO: ItemDosMeusDocumentos[] = [
	{ tipo: 'EXTRATO_BANCARIO', situacao: 'FALTA', documentoId: null, enviaPeloApp: true },
]

const negociacao = (financiamento: MeuFinanciamento | null, documentos = FALTA_O_EXTRATO) => (
	<MinhaCompraNegociacao
		aoAbrirDocumentos={() => {}}
		aoIr={aoIr}
		negociacao={NEGOCIACAO}
		empreendimento={EMPREENDIMENTO}
		financiamento={financiamento}
		etapas={linhaDoTempo({ negociacao: NEGOCIACAO, financiamento, documentos })}
		contato={contatoDoCorretor(NEGOCIACAO.corretor)}
	/>
)

export const Vazia: StoryObj = {
	parameters: { fidelity: { pen: 'UVzIJ' } },
	render: () => <MinhaCompraVazia aoIr={aoIr} />,
}

export const Interesse: StoryObj = {
	parameters: { fidelity: { pen: 't31Int' } },
	render: () => (
		<MinhaCompraInteresse
			aoIr={aoIr}
			interesse={{
				empreendimentoId: 'e1',
				empreendimentoNome: 'Residencial Jardim Sul',
				bairro: 'Mangabeira',
				enviadoEm: '2026-10-18T15:00:00.000Z',
			}}
			foto={predio}
		/>
	),
}

export const Negociacao: StoryObj = {
	parameters: { fidelity: { pen: 'bN0jI' } },
	render: () => (
		<MinhaCompraNegociacao
			aoAbrirDocumentos={() => {}}
			aoIr={aoIr}
			negociacao={NEGOCIACAO}
			empreendimento={EMPREENDIMENTO}
			financiamento={FINANCIAMENTO}
			etapas={linhaDoTempo({
				negociacao: NEGOCIACAO,
				financiamento: FINANCIAMENTO,
				documentos: FALTA_O_EXTRATO,
			})}
			contato={contatoDoCorretor(NEGOCIACAO.corretor)}
		/>
	),
}

/** Sem simulação: os números somem e a análise "ainda não começou". */
export const SemSimulacao: StoryObj = { render: () => negociacao(null) }

export const AssinaturaPendente: StoryObj = {
	render: () => negociacao({ ...FINANCIAMENTO, situacao: 'AGUARDANDO_ASSINATURA' }, []),
}

/** O corretor sem WhatsApp cadastrado: o cartão e o botão dizem a DW (I5, `w11ER`). */
export const CorretorSemWhatsapp: StoryObj = {
	render: () => (
		<MinhaCompraNegociacao
			aoAbrirDocumentos={() => {}}
			aoIr={aoIr}
			negociacao={{ ...NEGOCIACAO, corretor: { primeiroNome: 'Corretor', whatsapp: null } }}
			empreendimento={EMPREENDIMENTO}
			financiamento={FINANCIAMENTO}
			etapas={linhaDoTempo({
				negociacao: NEGOCIACAO,
				financiamento: FINANCIAMENTO,
				documentos: FALTA_O_EXTRATO,
			})}
			contato={contatoDoCorretor({ primeiroNome: 'Corretor', whatsapp: null })}
		/>
	),
}

/** O prédio sem foto: o bloco `ph-warm` no lugar. */
export const SemFoto: StoryObj = {
	render: () => (
		<MinhaCompraNegociacao
			aoAbrirDocumentos={() => {}}
			aoIr={aoIr}
			negociacao={NEGOCIACAO}
			empreendimento={{ ...EMPREENDIMENTO, foto: null }}
			financiamento={FINANCIAMENTO}
			etapas={linhaDoTempo({
				negociacao: NEGOCIACAO,
				financiamento: FINANCIAMENTO,
				documentos: FALTA_O_EXTRATO,
			})}
			contato={contatoDoCorretor(NEGOCIACAO.corretor)}
		/>
	),
}

export const Carregando: StoryObj = { render: () => <MinhaCompraVazia aoIr={aoIr} carregando /> }

/**
 * O cartão sozinho, sem WhatsApp do corretor: "Equipe DW" (`w11ER`). Sem quadro de aparelho, como a barra (`zr7Nu`); a
 * margem do pen (24 dos lados, 16 em cima e 24 embaixo) cabe a sombra do cartão.
 */
export const CartaoSemWhatsapp: StoryObj = {
	parameters: { quadro: false, fidelity: { pen: 'w11ER' } },
	render: () => (
		<div className="w-97.5 bg-bg-warm px-6 pt-4 pb-6">
			<CartaoDoCorretor contato={contatoDoCorretor({ primeiroNome: 'Corretor', whatsapp: null })} />
		</div>
	),
}
