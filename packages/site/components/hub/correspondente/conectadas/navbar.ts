import { AREAS_DO_CORRESPONDENTE } from '../../Navbar'

/** Onde o correspondente troca a disponibilidade (C06): o botão de perfil da navbar. */
export const PERFIL_DO_CORRESPONDENTE = '/dwhub/disponibilidade'

/** O menu reduzido e o atalho do perfil, iguais em toda tela que o correspondente abre. */
export const NAVBAR_DO_CORRESPONDENTE = {
	areas: AREAS_DO_CORRESPONDENTE,
	perfilHref: PERFIL_DO_CORRESPONDENTE,
	perfilRotulo: 'Minha disponibilidade',
}
