import type { MinhaNegociacao } from '../api/tipos'
import { WHATSAPP_DA_DW } from './contato'

/** O cartão `C2 · Corretor` (`ffgdr`) e o botão dele: quem aparece e para onde o botão leva. */
export type ContatoDoCorretor = {
	nome: string
	papel: string
	rotulo: string
	link: string
	/** O botão leva à DW, e não ao corretor: o texto que manda falar com ele também passa a dizer a DW. */
	pelaDw: boolean
}

/**
 * O cartão do corretor na Minha compra (task 31, decisão 2). Sem WhatsApp cadastrado, o geral da DW, e o cartão e o
 * rótulo dizem a DW (`w11ER`): o nome do corretor com o número da DW prometeria um canal que o dado não sustenta (I5 da
 * revisão do plano).
 */
export function contatoDoCorretor(corretor: MinhaNegociacao['corretor']): ContatoDoCorretor {
	if (corretor?.whatsapp)
		return {
			nome: corretor.primeiroNome,
			papel: 'Seu corretor na DW',
			pelaDw: false,
			rotulo: `Falar com ${corretor.primeiroNome} no WhatsApp`,
			link: `https://wa.me/55${corretor.whatsapp}`,
		}
	return {
		nome: 'Equipe DW',
		papel: corretor
			? 'Seu corretor ainda não tem WhatsApp aqui. Fale com a DW.'
			: 'Fale com a DW pelo WhatsApp.',
		rotulo: 'Falar com a DW no WhatsApp',
		link: WHATSAPP_DA_DW,
		pelaDw: true,
	}
}
