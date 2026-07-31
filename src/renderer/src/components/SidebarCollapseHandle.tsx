export function SidebarCollapseHandle({
  collapsed,
  onToggle
}: {
  collapsed: boolean
  onToggle: () => void
}) {
  return (
    <button
      className={`sidebar-handle${collapsed ? ' is-collapsed' : ''}`}
      onClick={onToggle}
      title={collapsed ? 'Afficher la sidebar' : 'Masquer la sidebar'}
    >
      <svg viewBox="0 0 16 16" width="13" height="13">
        <path
          d="M9.5 3 L4.5 8 L9.5 13"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  )
}
