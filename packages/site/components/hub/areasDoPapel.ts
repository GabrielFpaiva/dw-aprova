'use client'

import { createContext } from 'react'
import type { AreaHub } from './Navbar'

/**
 * As áreas do menu de quem está logado, para as telas que não dizem as suas. As telas do admin
 * servem ao Gerente desde a fase 2A e desenham o menu do admin; o `ExigePapel` põe aqui o do Gerente, e
 * a navbar dele vale em toda tela que ele abre (spec do Hub sem admin, "Telas › Gerente").
 */
export const AreasDoPapel = createContext<AreaHub[] | undefined>(undefined)
