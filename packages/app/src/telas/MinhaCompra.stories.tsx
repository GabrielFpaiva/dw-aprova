import type { Meta, StoryObj } from '@storybook/react-vite'
import type { ItemDosMeusDocumentos, MeuFinanciamento, MinhaNegociacao } from '../api/tipos'
import { linhaDoTempo } from '../lib/compra'
import { contatoDoCorretor } from '../lib/corretor'
import { MinhaCompraInteresse, MinhaCompraNegociacao, MinhaCompraVazia } from './MinhaCompra'

const meta: Meta = { title: 'Compra/Minha compra' }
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
const EMPREENDIMENTO = { nome: 'Residencial Jardim Sul', bairro: 'Mangabeira' }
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
		/>
	),
}

export const Negociacao: StoryObj = {
	parameters: { fidelity: { pen: 'bN0jI' } },
	render: () => negociacao(FINANCIAMENTO),
}

/** Sem simulação: os números somem e a análise "ainda não começou". */
export const SemSimulacao: StoryObj = { render: () => negociacao(null) }

export const AssinaturaPendente: StoryObj = {
	render: () => negociacao({ ...FINANCIAMENTO, situacao: 'AGUARDANDO_ASSINATURA' }, []),
}

/** O corretor sem WhatsApp cadastrado: o botão diz a DW (I5). */
export const CorretorSemWhatsapp: StoryObj = {
	render: () => (
		<MinhaCompraNegociacao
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

export const Carregando: StoryObj = { render: () => <MinhaCompraVazia aoIr={aoIr} carregando /> }
