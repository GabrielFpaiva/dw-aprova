import { DadosDoCorretor } from '@equipe/objects'

/** O CRECI, o WhatsApp e o CPF que o convite de corretor exige (task 64), como a API os grava. */
export const DADOS_DE_CORRETOR = { creci: '12345-F', whatsapp: '83999124477', cpf: '52998224725' } as const

export const dadosDeCorretor = (): DadosDoCorretor => new DadosDoCorretor(DADOS_DE_CORRETOR)
