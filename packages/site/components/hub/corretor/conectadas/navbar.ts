import { Plus, UserPlus } from 'lucide-react'
import { type AcaoDaNavbar, AREAS_DO_CORRETOR } from '../../Navbar'

/** O menu do corretor, igual em toda tela que ele abre — sem Financiamentos. */
export const NAVBAR_DO_CORRETOR = {
	areas: AREAS_DO_CORRETOR,
}

/**
 * O botão verde da B01, como o pen desenha (`M8sWBf`: "Novo lead", `user-plus`): abre o diálogo de
 * cadastro (task 18). A tela conectada o passa também ao carregando e ao erro, onde ele segue
 * abrindo o diálogo. Sem quem o abra (a story sem callback), fica desligado, nunca mudo.
 */
export function acaoNovoLead(aoClicar?: () => void): AcaoDaNavbar {
	return aoClicar
		? { rotulo: 'Novo lead', icone: UserPlus, iconeNoCelular: Plus, aoClicar }
		: { rotulo: 'Novo lead', icone: UserPlus, iconeNoCelular: Plus, desabilitado: true }
}
