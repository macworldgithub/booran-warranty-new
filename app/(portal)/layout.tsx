'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Sidebar } from '../../components/sidebar';
import { MobileNav } from '../../components/mobile-nav';
import { ToastProvider } from '../../components/toast';
import { UserProfile } from '../../lib/types';
import { api, clearStoredSession } from '../../lib/api';
import { ClerkSiteProvider } from '../../components/clerk-site-context';
import { canReadHistoricalArchive } from '../../lib/historical-archive';
import { MobileMenuProvider, useMobileMenu } from '../../components/mobile-menu-context';
import { PwaRegister } from '../../components/pwa-register';
import { PwaInstallBanner } from '../../components/pwa-install-banner';

function PortalLayoutInner({
  children,
  user,
}: {
  children: React.ReactNode;
  user: UserProfile;
}) {
  const { isOpen, closeMenu, openMenu } = useMobileMenu();

  return (
    <div className="flex min-h-screen bg-[#f8fafc] text-slate-900 relative">
      {/* Sidebar with desktop and mobile slide-over modes */}
      <Sidebar
        userRole={user.role}
        userName={user.name}
        userEmail={user.email}
        mobileOpen={isOpen}
        onMobileClose={closeMenu}
      />

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col min-w-0 overflow-x-hidden pb-20 lg:pb-8">
        {children}
      </main>

      {/* Bottom App Navigation Bar on Mobile */}
      <MobileNav userRole={user.role} onOpenMenu={openMenu} />

      {/* Progressive Web App Install Prompt & Offline Engine */}
      <PwaInstallBanner />
      <PwaRegister />
    </div>
  );
}

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let authorized = false;
    let sequence = 0;
    const authorize = async (showLoading: boolean) => {
      const request = ++sequence;
      if (showLoading) setLoading(true);
      const token = localStorage.getItem('booran_jwt') || localStorage.getItem('booran_auth_token');
      if (!token?.startsWith('session_v1.')) {
        clearStoredSession(); router.replace('/login'); return;
      }
      try {
        const profile = await api.getMe();
        if (!active || request !== sequence) return;
        localStorage.setItem('booran_user', JSON.stringify(profile));
        const role = profile.role;
        if (role !== 'ADMIN') {
          const allowed = role === 'CLERK'
            ? ['/dashboard', '/cases', '/loaners', '/test-drives', '/hoists']
            : ['/cases', '/brand-packs', '/hoists'];
          if (canReadHistoricalArchive(role, profile.email || '')) allowed.push('/historical-archive');
          if (!allowed.some(prefix => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
            router.replace(role === 'CLERK' ? '/dashboard' : '/cases'); return;
          }
        }
        authorized = true;
        setUser(profile); setLoading(false);
      } catch {
        if (active && request === sequence && showLoading) router.replace('/login');
      }
    };
    const refresh = () => { if (authorized) void authorize(false); };
    void authorize(true);
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      window.removeEventListener('focus', refresh);
    };
  }, [pathname, router]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f8fafc] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-2 border-[#E11F26]/20 border-t-[#E11F26] rounded-full animate-spin" />
          <span className="text-xs text-slate-700 font-bold tracking-wider uppercase">Verifying Authorization...</span>
        </div>
      </div>
    );
  }

  if (!user) return null;

  return (
    <ToastProvider>
      <ClerkSiteProvider key={JSON.stringify([user.id, user.role, user.authorizedSiteIds, user.defaultSiteId])} user={user}>
        <MobileMenuProvider>
          <PortalLayoutInner user={user}>
            {children}
          </PortalLayoutInner>
        </MobileMenuProvider>
      </ClerkSiteProvider>
    </ToastProvider>
  );
}
