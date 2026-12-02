'use client';

import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { Site, UserProfile } from '../lib/types';

export const ALL_ASSIGNED_SITES = 'ALL';

type ClerkSiteContextValue = {
  isClerk: boolean;
  activeSiteId: string;
  assignedSites: Site[];
  setActiveSiteId: (siteId: string) => void;
};

const ClerkSiteContext = createContext<ClerkSiteContextValue>({
  isClerk: false,
  activeSiteId: ALL_ASSIGNED_SITES,
  assignedSites: [],
  setActiveSiteId: () => undefined,
});

function storageKey(userId: string) {
  return `booran_active_site_${userId}`;
}

export function ClerkSiteProvider({
  user,
  children,
}: {
  user: UserProfile;
  children: React.ReactNode;
}) {
  const authorizedSiteIds = useMemo(
    () => user.authorizedSiteIds ?? (user.defaultSiteId ? [user.defaultSiteId] : []),
    [user.authorizedSiteIds, user.defaultSiteId],
  );
  const [assignedSites, setAssignedSites] = useState<Site[]>([]);
  const [activeSiteId, setActiveSiteState] = useState(() => {
    if (typeof window === 'undefined' || user.role === 'ADMIN') return ALL_ASSIGNED_SITES;
    const stored = localStorage.getItem(storageKey(user.id));
    if (stored === ALL_ASSIGNED_SITES && authorizedSiteIds.length > 1) return stored;
    if (stored && authorizedSiteIds.includes(stored)) return stored;
    return authorizedSiteIds.length === 1 ? authorizedSiteIds[0] : ALL_ASSIGNED_SITES;
  });

  useEffect(() => {
    setActiveSiteState(current => current === ALL_ASSIGNED_SITES || authorizedSiteIds.includes(current) ? current : authorizedSiteIds[0] || ALL_ASSIGNED_SITES);
    let current = true;
    api.getSites()
      .then((sites) => {
        if (current) setAssignedSites(sites.filter((site) => site.isActive !== false && (user.role === 'ADMIN' || authorizedSiteIds.includes(site.id))));
      })
      .catch(() => {
        if (current) setAssignedSites([]);
      });
    return () => { current = false; };
  }, [authorizedSiteIds, user.role]);

  const setActiveSiteId = (siteId: string) => {
    if (user.role === 'ADMIN') return;
    if (siteId !== ALL_ASSIGNED_SITES && !assignedSites.some(site => site.id === siteId && authorizedSiteIds.includes(site.id))) return;
    setActiveSiteState(siteId);
    localStorage.setItem(storageKey(user.id), siteId);
  };

  return (
    <ClerkSiteContext.Provider value={{ isClerk: user.role === 'CLERK', activeSiteId: authorizedSiteIds.includes(activeSiteId) ? activeSiteId : ALL_ASSIGNED_SITES, assignedSites, setActiveSiteId }}>
      {children}
    </ClerkSiteContext.Provider>
  );
}

export function useClerkSite() {
  return useContext(ClerkSiteContext);
}
