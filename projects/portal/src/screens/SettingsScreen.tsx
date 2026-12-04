import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { COLOR, FONT } from '@/design/tokens'
import { useIsMobile } from '@/design/viewport'
import { AppShell } from '@/components/AppShell'
import { SearchField } from '@/components/Hero'
import { Icon } from '@/components/icons'
import type { Crumb, MenuItem } from '@/components/Header'
import type { PortalRoute } from '@/components/PortalSidebar'
import { usePref } from '@/components/browser/prefs'
import { normalize } from '@/lib/format'
import { go } from '@/lib/router'

/**
 * Configurações — cópia da tela em produção (app.weknowhealthtech.com.br,
 * #/settings e #/userManagement), em dois níveis como lá:
 *
 *   Configurações       cards com ilustração (imagem de 177px em cima)
 *   └ Gerenciar usuários cards com o quadrado de cor e o ícone
 *
 * As medidas saíram da tela publicada, a 1600px: cards de 357px com 24 de
 * vão, título 20/400, descrição 16/24, cabeçalho com voltar, engrenagem e
 * título 24/500. As ilustrações são as do próprio produto, servidas de lá.
 *
 * O catálogo plano que estava aqui antes segue no histórico do git.
 */

const ASSETS = 'https://app.weknowhealthtech.com.br/assets/png'

/** Conteúdo de 1152px (a largura da busca em produção) mais os 32 de margem. */
const PAGE_WIDTH = 1152 + 64
const CARD_WIDTH = 357

type Destination = {
  id: string
  title: string
  description: string
  /** Para onde o card leva. */
  to: string
  image?: string
  /** Nível de dentro: o quadrado de cor com o ícone. */
  icon?: string
  color?: string
  /** Só o Administrador entra (ver `Profile`). */
  adminOnly?: boolean
}

/* Textos copiados de produção, palavra por palavra. */
const TOP: Destination[] = [
  {
    id: 'gerenciar-usuarios',
    title: 'Gerenciar usuários',
    description:
      'Gerencie usuários, grupos de contato, tarefas, conexões, e-mails e outras configurações administrativas.',
    to: '/configuracoes/gerenciar-usuarios',
    image: `${ASSETS}/user-management-folder.png`,
    adminOnly: true,
  },
  {
    id: 'ia',
    title: 'Configurações de IA',
    description: 'Gerencie o consumo e outras configurações relacionadas ao uso da Inteligencia Artificial.',
    to: '/configuracoes/ia',
    image: `${ASSETS}/ai-config.png`,
  },
  {
    id: 'notificacoes',
    title: 'Histórico de notificações',
    description: 'Visualize o histórico completo de notificações recebidas pelo sistema.',
    to: '/configuracoes/notificacoes',
    image: `${ASSETS}/notification-history.png`,
  },
  {
    id: 'mcp',
    title: 'Conectar assistentes de IA (MCP)',
    description:
      'Conecte o Claude, o ChatGPT ou outro assistente de IA compatível com MCP ao Weknow, para consultar metadados e componentes com as suas permissões.',
    to: '/configuracoes/conectar-claude-chatgpt',
    image: `${ASSETS}/ai-config.png`,
  },
]

const USER_MANAGEMENT: Destination[] = [
  {
    id: 'usuarios',
    title: 'Cadastro de usuários',
    description: 'Crie e gerencie usuários com permissões personalizadas.',
    to: '/configuracoes/usuarios',
    icon: 'person',
    color: '#2768e7',
  },
  {
    id: 'grupos-de-contato',
    title: 'Grupos de contatos',
    description: 'Agrupe contatos e automatize o envio de dashboards e comunicações.',
    to: '/configuracoes/grupos-de-contato',
    icon: 'contacts',
    color: '#b38fce',
  },
  {
    id: 'grupos-de-usuarios',
    title: 'Grupos de usuários',
    description: 'Organize permissões e acessos por grupos personalizados.',
    to: '/configuracoes/grupos-de-usuarios',
    icon: 'group',
    color: '#ed6f6f',
  },
]

/**
 * Perfil simulado, para responder como fica o card de quem não é
 * administrador. A troca mora no menu "…" da barra de topo: um seletor na
 * própria tela ocuparia espaço que a interface real não tem.
 */
type Profile = 'administrador' | 'visualizador'
const PROFILES: Profile[] = ['administrador', 'visualizador']

/** Texto da dica do card bloqueado — proposta, ainda não validada. */
const ADMIN_ONLY_HINT = 'Disponível apenas para administradores.'

function profileMenuItem(profile: Profile, onChange: (p: Profile) => void): MenuItem {
  return profile === 'administrador'
    ? { icon: 'visibility', label: 'Ver como Visualizador', onClick: () => onChange('visualizador') }
    : { icon: 'admin_panel_settings', label: 'Ver como Administrador', onClick: () => onChange('administrador') }
}

function PageHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <div className="flex items-center gap-4">
      <button type="button" onClick={onBack} aria-label="Voltar" className="wk-icon-btn flex items-center justify-center">
        <Icon name="arrow_back" size={24} color={COLOR.navLabel} />
      </button>
      <Icon name="settings" size={28} color={COLOR.navLabel} />
      <h1 className="text-[24px] leading-[28px] font-medium" style={{ fontFamily: FONT, color: COLOR.text }}>
        {title}
      </h1>
    </div>
  )
}

/**
 * O card de produção: caixa branca, fio de 1px e raio 4. O de cima traz a
 * ilustração; o de dentro, o quadrado de cor de 32px com o ícone fino.
 *
 * Bloqueado, ele continua no lugar — some só a ação. Fica a 50% e, no
 * hover, a dica diz por quê, embaixo do card como a dica de produção
 * (`mattooltipposition="below"`).
 */
/**
 * Dica do card bloqueado: segue o mouse, logo abaixo e à direita do cursor.
 * Presa a um canto do card ela ficava longe de onde se olha (num card de
 * 300px de altura) e caía em cima do card da linha de baixo. Mesmo
 * acabamento da dica escura do portal (ver `@ds/Tooltip`).
 */
function useCursorHint(text: string) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  const timer = useRef(0)
  const last = useRef({ x: 0, y: 0 })
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const track = (e: React.MouseEvent) => {
    last.current = { x: e.clientX, y: e.clientY }
    setAt((cur) => (cur ? last.current : cur))
  }
  const enter = (e: React.MouseEvent) => {
    last.current = { x: e.clientX, y: e.clientY }
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setAt(last.current), 250)
  }
  const leave = () => {
    window.clearTimeout(timer.current)
    setAt(null)
  }

  const hint = at
    ? createPortal(
        <div
          role="tooltip"
          className="wk-tip pointer-events-none fixed z-50 whitespace-nowrap"
          style={{
            left: Math.min(at.x + 12, window.innerWidth - 280),
            top: at.y + 20,
            background: 'var(--wk-toast-bg)',
            color: 'var(--wk-toast-text)',
            fontFamily: FONT,
            fontSize: 12,
            lineHeight: '16px',
            padding: '6px 10px',
            borderRadius: 6,
            boxShadow: 'var(--wk-shadow-menu)',
          }}
        >
          {text}
        </div>,
        document.body,
      )
    : null

  return { handlers: { onMouseEnter: enter, onMouseMove: track, onMouseLeave: leave }, hint }
}

function DestinationCard({ item, locked }: { item: Destination; locked: boolean }) {
  const tip = useCursorHint(ADMIN_ONLY_HINT)
  return (
    <div {...(locked ? tip.handlers : {})} className="relative" style={{ width: CARD_WIDTH }}>
      <div
        role="listitem"
        className={`relative h-full flex flex-col overflow-hidden rounded-[4px] border border-[var(--wk-card-border)] bg-[var(--wk-card-surface)] transition-colors ${
          locked ? 'opacity-50' : 'hover:bg-[var(--wk-card-surface-hover)]'
        }`}
      >
        <button
          type="button"
          onClick={() => go(item.to)}
          disabled={locked}
          aria-label={item.title}
          aria-disabled={locked}
          className={`absolute inset-0 outline-none focus-visible:shadow-[0_0_0_2px_var(--wk-primary)] ${
            locked ? 'cursor-not-allowed' : 'cursor-pointer'
          }`}
        />
        {/* Em produção a <img> mede 177 com 16 de padding embaixo: a ilustração
            ocupa 161 (a proporção dela, 533×242, em 355 de largura) e sobra
            uma faixa branca entre ela e o título. */}
        {item.image && <img src={item.image} alt="" draggable={false} className="w-full h-[161px] mb-4 object-cover" />}
        <div className={`pointer-events-none flex flex-col ${item.image ? 'px-6 pb-6' : 'p-6 pb-8'}`}>
          {item.icon && (
            <span
              className="mb-6 flex items-center justify-center rounded-[4px]"
              style={{ width: 32, height: 32, background: item.color }}
            >
              <Icon name={item.icon} size={24} weight={100} color="#fff" />
            </span>
          )}
          <h2 className="text-[20px] leading-[24px]" style={{ fontFamily: FONT, color: COLOR.text }}>
            {item.title}
          </h2>
          <p className="mt-2 text-[16px] leading-[24px]" style={{ fontFamily: FONT, color: COLOR.textMuted }}>
            {item.description}
          </p>
        </div>
      </div>
      {locked && tip.hint}
    </div>
  )
}

export function SettingsScreen({
  onRoute,
  level = 'top',
}: {
  onRoute: (route: PortalRoute) => void
  level?: 'top' | 'usuarios'
}) {
  const isMobile = useIsMobile()
  const [query, setQuery] = useState('')
  // Abre como Visualizador: é o caso em discussão, com o card bloqueado.
  const [profile, setProfile] = usePref<Profile>('wk-portal-perfil', PROFILES, 'visualizador')
  const q = normalize(query.trim())
  const inner = level === 'usuarios'

  const items = useMemo(() => {
    const all = inner ? USER_MANAGEMENT : TOP
    return q ? all.filter((d) => [d.title, d.description].some((s) => normalize(s).includes(q))) : all
  }, [inner, q])

  const title = inner ? 'Gerenciar usuários' : 'Configurações'
  const trail: Crumb[] = [
    { label: 'Portal', icon: <Icon name="home" size={24} />, iconOnly: true, onClick: () => onRoute('portal') },
    inner ? { label: 'Configurações', onClick: () => go('/configuracoes') } : { label: 'Configurações' },
    ...(inner ? [{ label: 'Gerenciar usuários' }] : []),
  ]

  return (
    <AppShell
      route="configuracoes"
      onNavigate={onRoute}
      trail={trail}
      menuItems={[profileMenuItem(profile, setProfile)]}
    >
      <div
        className={`mx-auto flex flex-col ${isMobile ? 'px-4 pt-6 pb-16' : 'px-8 pt-20 pb-24'}`}
        style={{ maxWidth: PAGE_WIDTH }}
      >
        <PageHeader title={title} onBack={() => (inner ? go('/configuracoes') : onRoute('portal'))} />
        {/* Em produção só o primeiro nível tem busca. */}
        {!inner && (
          <div className="mt-[50px]">
            <SearchField query={query} onQuery={setQuery} placeholder="Pesquise nas configurações" />
          </div>
        )}
        <div role="list" className={`flex flex-wrap gap-6 ${inner ? 'mt-[50px]' : 'mt-12'}`}>
          {items.map((item) => (
            <DestinationCard key={item.id} item={item} locked={Boolean(item.adminOnly) && profile !== 'administrador'} />
          ))}
          {items.length === 0 && (
            <p className="text-[14px] py-2" style={{ fontFamily: FONT, color: COLOR.textMuted }}>
              Nenhuma configuração com esse nome.
            </p>
          )}
        </div>
      </div>
    </AppShell>
  )
}
