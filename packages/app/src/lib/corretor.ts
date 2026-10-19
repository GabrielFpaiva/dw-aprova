import type { MinhaNegociacao } from '../api/tipos'
import { WHATSAPP_DA_DW } from './contato'

/**
 * O botão do corretor na Minha compra (task 31, decisão 2). Sem WhatsApp cadastrado, o geral da DW, e o rótulo diz a DW:
 * o nome do corretor com o número da DW prometeria um canal que o dado não sustenta (I5 da revisão do plano).
 */
export function contatoDoCorretor(corretor: MinhaNegociacao['corretor']): { rotulo: string; link: string } {
	if (corretor?.whatsapp)
		return {
			rotulo: `Falar com ${corretor.primeiroNome} no WhatsApp`,
			link: `https://wa.me/55${corretor.whatsapp}`,
		}
	return { rotulo: 'Falar com a DW no WhatsApp', link: WHATSAPP_DA_DW }
}
