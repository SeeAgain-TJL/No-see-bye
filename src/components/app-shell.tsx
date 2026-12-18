'use client';
import { clearTabDrafts } from "@/lib/tab-drafts";
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useApp } from './providers';
import { Icon } from './icons';
import { BrandMark } from './brand-mark';
import { Avatar } from './avatar';
import { api } from '@/lib/client';
import { QuickSearch } from './quick-search';
import { ThemeSwitcher } from './theme-provider';
import { ImmersiveMotion } from './immersive-motion';
export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname(), router = useRouter();
  const [publicScope, setPublicScope] = useState(false);
  const { user, loading, refresh, notify } = useApp();
  const active = path === '/' ? 'home' : path.startsWith('/admin') ? 'admin' : path === '/settings' ? 'settings' : path.includes('trash') ? 'trash' : path === '/memories/new' ? 'new' : path.startsWith('/memories') ? (publicScope ? 'discover' : 'memories') : '';
  const linkClass = (key: string) => 'nav-link' + (active === key ? ' active' : '');
  async function logout() {
    try { await api('/api/auth/logout', { method: 'POST' }); if (user) clearTabDrafts(user.id); await refresh(); router.push('/'); notify('已安全退出'); } catch (error) { notify((error as Error).message); }
  }
  return <div className='app-shell'>
    {path.startsWith('/memories') && <Suspense fallback={null}><JournalScope onChange={setPublicScope} /></Suspense>}
    <ImmersiveMotion />
    <aside className='sidebar'>
      <Link prefetch={false} href='/' className='brand'><BrandMark /><span>不说再见<small>NO SEE BYE</small></span></Link>
      <nav aria-label='主要导航'>
        <Link prefetch={false} href='/' className={linkClass('home')} aria-current={active === 'home' ? 'page' : undefined}><Icon name='home' />我的主页</Link>
        <Link prefetch={false} href='/memories' className={linkClass('memories')} aria-current={active === 'memories' ? 'page' : undefined}><Icon name='book' />我的日常</Link>
        <Link prefetch={false} href='/memories?scope=public' className={linkClass('discover')} aria-current={active === 'discover' ? 'page' : undefined}><Icon name='globe' />发现日常</Link>
      </nav>
      <div className='sidebar-bottom'>
        {user?.role === 'admin' && <Link prefetch={false} href='/admin' className={linkClass('admin')} aria-current={active === 'admin' ? 'page' : undefined}><Icon name='grid' />管理台</Link>}
        <Link prefetch={false} href='/memories/new' className='sidebar-compose'><Icon name='plus' size={18} /><span>记录日常</span><Icon name='arrow' size={16} /></Link>
        <Link prefetch={false} href='/memories/trash' className={linkClass('trash')} aria-current={active === 'trash' ? 'page' : undefined}><Icon name='trash' />回收站</Link>
        <Link prefetch={false} href='/settings' className={linkClass('settings')} aria-current={active === 'settings' ? 'page' : undefined}><Icon name='settings' />设置</Link>
      </div>
    </aside>
    <div className='app-body'>
      <header className='topbar'>
        <span className='breadcrumb'>我的空间<span>/</span>{({ admin: '管理台', settings: '设置', trash: '回收站', memories: '我的日常', discover: '发现日常', new: '记录日常' } as Record<string, string>)[active] || '首页'}</span>
        <Link prefetch={false} href='/' className='mobile-brand' aria-label='首页'><BrandMark /><span>不说再见</span></Link>
        <div className='account'>
          <QuickSearch /><span className='account-divider' aria-hidden='true' /><ThemeSwitcher />
          {loading ? <span className='muted small'>连接中…</span> : user ? <>
            <Link prefetch={false} href='/settings' className='account-avatar-link' aria-label='账号设置'><Avatar name={user.displayName || user.username} src={user.avatarUrl} /></Link>
            <button type='button' className='icon-button account-logout' title='退出登录' aria-label='退出登录' onClick={logout}><Icon name='logout' size={17} /></button>
          </> : <Link prefetch={false} className='button small-button' href='/login'>登录<Icon name='arrow' size={15} /></Link>}
        </div>
      </header>
      <main id='main' className='main-content'>{path === '/' ? children : <Suspense fallback={<div className='loading-panel'>加载中…</div>}>{children}</Suspense>}</main>
    </div>
    <nav className='mobile-nav' aria-label='移动导航'>
      <Link prefetch={false} href='/' aria-current={active === 'home' ? 'page' : undefined}><Icon name='home' size={21} /><span>首页</span></Link>
      <Link prefetch={false} href='/memories' aria-current={active === 'memories' ? 'page' : undefined}><Icon name='book' size={21} /><span>日常</span></Link>
      <Link prefetch={false} href='/memories/new' className='mobile-add' aria-label='新建记录' aria-current={active === 'new' ? 'page' : undefined}><Icon name='plus' size={24} /></Link>
      <Link prefetch={false} href='/memories?scope=public' aria-current={active === 'discover' ? 'page' : undefined}><Icon name='globe' size={21} /><span>发现</span></Link>
      <Link prefetch={false} href='/settings' aria-current={active === 'settings' ? 'page' : undefined}><Icon name='settings' size={21} /><span>我的</span></Link>
    </nav>
  </div>;
}

// Only the active journal tab depends on the query string; the shell and home cover can be sent in HTML.
function JournalScope({ onChange }: { onChange: (value: boolean) => void }) {
  const isPublic = useSearchParams().get('scope') === 'public';
  useEffect(() => { onChange(isPublic); }, [isPublic, onChange]);
  return null;
}
