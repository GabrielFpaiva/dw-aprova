import type { Meta, StoryObj } from '@storybook/react-vite'
import type { Empreendimento } from '../api/tipos'
import { Detalhe } from './Detalhe'
import sala from './fotos-de-exemplo/sala.jpg'

const RESIDENCIAL: Empreendimento = {
	id: '0b9d7a52-1111-4c5e-9a0b-000000000001',
	nome: 'Residencial Jardim Sul',
	endereco: {
		logradouro: 'Rua das Acácias',
		numero: '120',
		bairro: 'Mangabeira',
		cidade: 'João Pessoa',
		uf: 'PB',
		cep: '58055000',
	},
	descricao: '',
	caracteristicas: ['Varanda', 'Elevador', 'Piscina', 'Garagem', 'Portaria 24h', 'Área de lazer'],
	// oito fotos, como o "1 / 8" do pen; a chave do React é a URL, então cada uma leva um marcador
	galeria: Array.from({ length: 8 }, (_, i) => `${sala}#${i + 1}`),
	galeriaChaves: [],
	publicado: true,
	valor: '189000.00',
}

const meta: Meta<typeof Detalhe> = {
	title: 'Explorar/16 · Detalhe do imóvel',
	component: Detalhe,
	args: {
		empreendimento: RESIDENCIAL,
		faixa: { quartos: { de: 2, ate: 2 }, metragem: { de: 45, ate: 45 } },
		aoVoltar: () => {},
		aoTerInteresse: () => {},
	},
	parameters: { fundoDaBarraDeStatus: 'bg-ph-warm' },
}
export default meta

export const Padrao: StoryObj<typeof Detalhe> = { parameters: { fidelity: { pen: 'y8fQz' } } }
/** Sem o valor do empreendimento, o "A partir de" some (I2); sem faixa na vitrine, a linha de quartos também. */
export const SemValor: StoryObj<typeof Detalhe> = {
	args: { empreendimento: { ...RESIDENCIAL, valor: null }, faixa: undefined },
}
export const SemFoto: StoryObj<typeof Detalhe> = { args: { empreendimento: { ...RESIDENCIAL, galeria: [] } } }
export const Carregando: StoryObj<typeof Detalhe> = { args: { empreendimento: undefined } }
