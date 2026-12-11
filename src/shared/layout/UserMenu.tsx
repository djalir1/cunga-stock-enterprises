import { Link } from 'react-router-dom';
import { Bell, LogOut, Moon, Settings, Sun } from 'lucide-react';
import { useTheme } from '@/contexts/ThemeContext';
import { useAuth } from '@/contexts/AuthContext';
import { useT } from '@/shared/i18n/I18nProvider';
import { Avatar, AvatarFallback } from '@/shared/ui/avatar';
import { Button } from '@/shared/ui/button';
import { toast } from 'sonner';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';
import type { MessageKey } from '@/shared/i18n/messages';

export const initials = (name?: string | null) =>
  (name ?? '').split(/\s+/).filter(Boolean).map(n => n[0]).join('').toUpperCase().slice(0, 2) || '?';

export function UserMenu() {
  const t = useT();
  const { access, divisions, can, signOut } = useAuth();
  const { theme, toggleTheme } = useTheme();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="rounded-full" aria-label={t('shell.userMenu')}>
          <Avatar className="h-8 w-8">
            <AvatarFallback className="bg-primary/10 text-primary text-sm font-semibold">{initials(access?.full_name)}</AvatarFallback>
          </Avatar>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="font-normal">
          <p className="font-semibold truncate">{access?.full_name || t('common.user')}</p>
          <p className="text-xs text-muted-foreground truncate">{access?.email}</p>
          {access && (
            <p className="text-xs text-muted-foreground mt-1">
              {t(`status.role_${access.role}` as MessageKey)}
              {!access.sees_all && divisions.length > 0 && ` · ${divisions.map(d => d.short_name).join(', ')}`}
            </p>
          )}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/notifications"><Bell className="w-4 h-4 mr-2" aria-hidden /> {t('nav.pages.notifications')}</Link>
        </DropdownMenuItem>
        {can('settings.edit') && (
          <DropdownMenuItem asChild>
            <Link to="/admin/settings"><Settings className="w-4 h-4 mr-2" aria-hidden /> {t('nav.pages.settings')}</Link>
          </DropdownMenuItem>
        )}
        {/* Light / dark: the top-bar button is hidden on phones, so it lives here too */}
        <DropdownMenuItem onSelect={e => { e.preventDefault(); toggleTheme(); }}>
          {theme === 'light' ? <Moon className="w-4 h-4 mr-2" aria-hidden /> : <Sun className="w-4 h-4 mr-2" aria-hidden />}
          {theme === 'light' ? t('shell.darkMode') : t('shell.lightMode')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={async () => { await signOut(); toast.success(t('auth.signedOut'), { description: t('auth.signedOutText') }); }} className="text-destructive focus:text-destructive">
          <LogOut className="w-4 h-4 mr-2" aria-hidden /> {t('common.signOut')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
